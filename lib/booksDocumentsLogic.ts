// Pure rules for the documents kept with the books. Storage and database:
// lib/booksDocuments.ts.

export const DOCUMENT_TYPES = ["pdf", "png", "jpg", "jpeg", "heic", "csv", "xlsx", "xls", "docx", "doc", "txt", "zip"];
export const MAX_DOCUMENT_BYTES = 45 * 1024 * 1024;

export function extensionOf(fileName: string): string {
  const match = /\.([a-z0-9]+)$/i.exec(fileName.trim());
  return match ? match[1].toLowerCase() : "";
}

export function documentProblem(fileName: string, bytes: number): string | null {
  if (!DOCUMENT_TYPES.includes(extensionOf(fileName))) {
    return "That kind of file can't be added. Use a PDF, picture, spreadsheet or Word file.";
  }
  if (bytes <= 0) return "That file is empty.";
  if (bytes > MAX_DOCUMENT_BYTES) return "That file is over 45 MB.";
  return null;
}

// "Balance Sheet 2025.pdf" from the picked file, or the typed name with
// the file's own ending.
export function documentName(typed: string, fileName: string): string {
  const ext = extensionOf(fileName);
  const base = (typed.trim() || fileName.trim()).replace(/[\r\n"\\/]+/g, " ").trim().slice(0, 150);
  return extensionOf(base) === ext ? base : `${base}.${ext}`;
}

// Our own stored paths only: "2025/<uuid>.pdf".
export function isDocumentPath(path: string, year: number): boolean {
  const match = /^(\d{4})\/[0-9a-f-]{36}\.([a-z0-9]+)$/.exec(path);
  return match !== null && Number(match[1]) === year && DOCUMENT_TYPES.includes(match[2]);
}

export function fileSizeLabel(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
