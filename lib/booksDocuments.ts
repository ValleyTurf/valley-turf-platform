// Documents kept with the books: QuickBooks reports, statements, tax
// forms. Private storage bucket plus a table (migration 156).
import "server-only";
import { supabaseServer } from "@/lib/supabase-server";

export const DOCUMENTS_BUCKET = "books-documents";

export type BooksDocument = {
  id: string;
  year: number;
  name: string;
  path: string;
  sizeBytes: number;
  uploadedByName: string | null;
  createdAt: string;
};

const COLUMNS = "id, year, name, path, size_bytes, uploaded_by_name, created_at";

function toDocument(row: Record<string, unknown>): BooksDocument {
  return {
    id: row.id as string,
    year: Number(row.year),
    name: row.name as string,
    path: row.path as string,
    sizeBytes: Number(row.size_bytes ?? 0),
    uploadedByName: row.uploaded_by_name as string | null,
    createdAt: row.created_at as string,
  };
}

// null means migration 156 hasn't been run yet.
export async function listDocuments(): Promise<BooksDocument[] | null> {
  const { data, error } = await supabaseServer
    .from("books_documents")
    .select(COLUMNS)
    .order("year", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) {
    if (/does not exist|could not find|schema cache/i.test(error.message)) return null;
    throw new Error(`Couldn't read the documents: ${error.message}`);
  }
  return (data ?? []).map(toDocument);
}

export async function getDocument(id: string): Promise<BooksDocument | null> {
  const { data, error } = await supabaseServer.from("books_documents").select(COLUMNS).eq("id", id).maybeSingle();
  if (error) throw new Error(`Couldn't read the document: ${error.message}`);
  return data ? toDocument(data) : null;
}
