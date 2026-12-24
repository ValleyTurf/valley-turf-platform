"use client";

import { useRef, useState, useTransition } from "react";
import { buttonClass } from "@/app/components/ui";
import { DOCUMENT_TYPES, documentProblem } from "@/lib/booksDocumentsLogic";
import { supabaseBrowser } from "@/lib/supabase-browser";
import { finishDocumentUpload, startDocumentUpload } from "./documentActions";

const input =
  "mt-1 w-full rounded-lg border border-[#d9d4c6] bg-white px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20";
const label = "text-xs font-semibold text-[#6b705c]";

// `bucket` comes from the page so this file doesn't pull in server code.
export default function DocumentUpload({
  years,
  defaultYear,
  bucket,
}: {
  years: number[];
  defaultYear: number;
  bucket: string;
}) {
  const form = useRef<HTMLFormElement>(null);
  const [pending, start] = useTransition();
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  async function send(data: FormData) {
    const files = data.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
    const year = Number(data.get("year"));
    // One typed name can't fit several files.
    const typedName = files.length === 1 ? String(data.get("name") ?? "") : "";
    const failed: string[] = [];

    for (const file of files) {
      const problem = documentProblem(file.name, file.size);
      if (problem) {
        failed.push(`${file.name}: ${problem}`);
        continue;
      }
      const prep = await startDocumentUpload({ year, fileName: file.name, bytes: file.size });
      if (prep.error !== null) {
        failed.push(`${file.name}: ${prep.error}`);
        continue;
      }
      const { error } = await supabaseBrowser.storage.from(bucket).uploadToSignedUrl(prep.path, prep.token, file);
      if (error) {
        failed.push(`${file.name}: ${error.message}`);
        continue;
      }
      const done = await finishDocumentUpload({
        year,
        path: prep.path,
        typedName,
        fileName: file.name,
        bytes: file.size,
      });
      if (done.error) failed.push(`${file.name}: ${done.error}`);
    }

    if (failed.length > 0) {
      setNote({ ok: false, text: failed.join(" ") });
    } else {
      setNote({ ok: true, text: files.length === 1 ? "Added." : `${files.length} added.` });
      form.current?.reset();
    }
  }

  return (
    <form
      ref={form}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        setNote(null);
        start(() => send(data));
      }}
      className="grid gap-3 sm:grid-cols-4"
    >
      <label className={`${label} sm:col-span-2`}>
        Files
        <input
          name="files"
          type="file"
          multiple
          required
          accept={DOCUMENT_TYPES.map((t) => `.${t}`).join(",")}
          className={input}
        />
      </label>
      <label className={label}>
        Year it covers
        <select name="year" defaultValue={defaultYear} className={input}>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </label>
      <label className={label}>
        Name (optional)
        <input name="name" maxLength={150} className={input} />
      </label>
      <div className="flex flex-wrap items-center gap-3 sm:col-span-4">
        <button disabled={pending} className={buttonClass("primary")}>
          {pending ? "Adding..." : "Add"}
        </button>
        {note && (
          <p role="status" className={`text-sm font-semibold ${note.ok ? "text-green-700" : "text-red-700"}`}>
            {note.text}
          </p>
        )}
      </div>
    </form>
  );
}
