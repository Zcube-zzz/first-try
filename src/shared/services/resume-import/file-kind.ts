/**
 * Pure, so the browser can reject an unusable file before any upload starts.
 * Keep this file free of Node and React imports.
 */

import type { ResumeImportFileKind } from './types';

const imageExtensions = ['png', 'jpg', 'jpeg', 'webp', 'bmp'];
const textExtensions = ['txt', 'md', 'markdown'];

export function detectFileKind(
  name: string,
  type: string
): ResumeImportFileKind | null {
  const extension = name.toLowerCase().split('.').pop() ?? '';
  const mime = type.toLowerCase();
  if (extension === 'pdf' || mime === 'application/pdf') return 'pdf';
  if (extension === 'docx') return 'document';
  if (
    mime ===
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ) {
    return 'document';
  }
  if (
    imageExtensions.includes(extension) ||
    /^image\/(png|jpe?g|webp|bmp)$/.test(mime)
  ) {
    return 'image';
  }
  if (mime.startsWith('text/') || textExtensions.includes(extension)) {
    return 'text';
  }
  return null;
}
