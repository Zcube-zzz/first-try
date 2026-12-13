/**
 * Builds a small valid PDF with one line of Helvetica text per page. Used where
 * a test needs many pages (or a specific page count) without a binary fixture.
 */
export function buildMinimalPdf(pages: number, text = 'Resume page') {
  const objects: string[] = [];
  const add = (body: string) => {
    objects.push(body);
    return objects.length; // 1-based object number
  };

  const catalog = add(''); // reserved, filled below
  const pagesId = add('');
  const fontId = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const kids: number[] = [];
  for (let index = 1; index <= pages; index += 1) {
    // An empty `text` yields a page without any text layer.
    const content =
      text === ''
        ? ''
        : `BT /F1 12 Tf 10 70 Td (${text} ${index}, placeholder with product manager skills SQL Python 2024) Tj ET`;
    const streamId = add(
      `<< /Length ${Buffer.byteLength(content)} >>\nstream\n${content}\nendstream`
    );
    const pageId = add(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 300 144] ` +
        `/Contents ${streamId} 0 R /Resources << /Font << /F1 ${fontId} 0 R >> >> >>`
    );
    kids.push(pageId);
  }
  objects[catalog - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${kids
    .map((id) => `${id} 0 R`)
    .join(' ')}] /Count ${pages} >>`;

  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(body));
    body += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xref = Buffer.byteLength(body);
  body += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const offset of offsets)
    body += `${String(offset).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objects.length + 1} /Root ${catalog} 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

/** An empty page: no text layer at all. */
export function buildImagelessBlankPdf() {
  return buildMinimalPdf(1, '');
}
