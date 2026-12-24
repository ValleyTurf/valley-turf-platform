"use server";

import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase-server";
import { recordAuditLog } from "@/lib/auditLog";
import { requireBooks } from "@/lib/booksAccess";
import { DOCUMENTS_BUCKET, getDocument } from "@/lib/booksDocuments";
import { documentName, documentProblem, extensionOf, isDocumentPath } from "@/lib/booksDocumentsLogic";

const messageOf = (error: unknown) => (error instanceof Error ? error.message : "Something went wrong.");
const validYear = (year: number) => Number.isInteger(year) && year >= 2000 && year <= 2100;

// Step 1: a one-time address the browser sends the file to directly, so a
// big PDF doesn't have to pass through the app server.
export async function startDocumentUpload(input: {
  year: number;
  fileName: string;
  bytes: number;
}): Promise<{ path: string; token: string; error: null } | { error: string }> {
  try {
    await requireBooks();
    if (!validYear(input.year)) return { error: "Pick a year." };
    const problem = documentProblem(input.fileName, input.bytes);
    if (problem) return { error: problem };
    const path = `${input.year}/${crypto.randomUUID()}.${extensionOf(input.fileName)}`;
    const { data, error } = await supabaseServer.storage.from(DOCUMENTS_BUCKET).createSignedUploadUrl(path);
    if (error || !data) return { error: error?.message ?? "Couldn't start the upload." };
    return { path: data.path, token: data.token, error: null };
  } catch (error) {
    return { error: messageOf(error) };
  }
}

// Step 2: the browser reports the file went up, so list it.
export async function finishDocumentUpload(input: {
  year: number;
  path: string;
  typedName: string;
  fileName: string;
  bytes: number;
}): Promise<{ error: string | null }> {
  try {
    const actor = await requireBooks();
    if (!validYear(input.year) || !isDocumentPath(input.path, input.year)) return { error: "That upload isn't valid." };
    const name = documentName(input.typedName, input.fileName);
    const { data, error } = await supabaseServer
      .from("books_documents")
      .insert({
        year: input.year,
        name,
        path: input.path,
        size_bytes: Math.max(0, Math.round(input.bytes)),
        uploaded_by_name: actor.name,
      })
      .select("id")
      .single();
    if (error) {
      await supabaseServer.storage.from(DOCUMENTS_BUCKET).remove([input.path]);
      return { error: error.message };
    }
    await recordAuditLog({
      actor,
      action: "create",
      entityType: "books_document",
      entityId: data.id as string,
      entityLabel: name,
      after: { year: input.year, name },
    });
    revalidatePath("/revenue/year-end");
    return { error: null };
  } catch (error) {
    return { error: messageOf(error) };
  }
}

export async function removeDocument(id: string): Promise<void> {
  const actor = await requireBooks();
  const document = await getDocument(id);
  if (!document) return;
  const { error } = await supabaseServer.from("books_documents").delete().eq("id", id);
  if (error) throw new Error(`Couldn't delete it: ${error.message}`);
  const { error: fileError } = await supabaseServer.storage.from(DOCUMENTS_BUCKET).remove([document.path]);
  if (fileError) console.error("Couldn't delete a books document file:", fileError.message);
  await recordAuditLog({
    actor,
    action: "delete",
    entityType: "books_document",
    entityId: id,
    entityLabel: document.name,
    before: { year: document.year, name: document.name },
  });
  revalidatePath("/revenue/year-end");
}
