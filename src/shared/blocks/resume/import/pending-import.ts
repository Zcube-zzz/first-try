/**
 * Hands a file chosen on the landing page to the upload page. It lives in
 * module memory for one client-side navigation only: nothing is stored, and
 * a full page load simply finds nothing waiting.
 */

let pending: File | null = null;

export function setPendingImport(file: File) {
  pending = file;
}

/** Takes the waiting file; a second call gets nothing. */
export function takePendingImport() {
  const file = pending;
  pending = null;
  return file;
}
