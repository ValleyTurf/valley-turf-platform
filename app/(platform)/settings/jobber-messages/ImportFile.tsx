"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { buttonClass } from "@/app/components/ui";
import type { SavedMessage } from "@/lib/jobberMessagesLogic";
import type { SavedLead, SavedRecord } from "@/lib/jobberRecordsLogic";
import { importLeadSources, importMessages, importRecords } from "./actions";

const AT_A_TIME = 500;
const WRONG = "That file isn't one of the Jobber files.";
const count = (n: number) => n.toLocaleString("en-US");

type JobberFile = { messages?: SavedMessage[]; records?: SavedRecord[]; leads?: SavedLead[] };

export default function ImportFile() {
  const router = useRouter();
  const [progress, setProgress] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function load(file: File) {
    setResult(null);
    setProgress("Reading the file");
    try {
      const { messages, records, leads } = JSON.parse(await file.text()) as JobberFile;
      const saveAll = async <T,>(rows: T[], save: (batch: T[]) => Promise<{ error: string | null }>) => {
        for (let at = 0; at < rows.length; at += AT_A_TIME) {
          setProgress(`Saving ${count(at)} of ${count(rows.length)}`);
          const { error } = await save(rows.slice(at, at + AT_A_TIME));
          if (error) throw new Error(error);
        }
      };
      if (Array.isArray(messages) && messages.length > 0) {
        await saveAll(messages, importMessages);
        setResult({ ok: true, text: "All the messages are in." });
      } else if (Array.isArray(records) && records.length > 0) {
        await saveAll(records, importRecords);
        const { error, filled } = await importLeadSources(leads ?? []);
        if (error) throw new Error(error);
        setResult({ ok: true, text: `${count(records.length)} invoices and quotes are in, and ${count(filled)} customers now show where they came from.` });
      } else {
        throw new Error(WRONG);
      }
      router.refresh();
    } catch (error) {
      const text = error instanceof SyntaxError ? WRONG : error instanceof Error ? error.message : "Lost the connection.";
      setResult({ ok: false, text: `${text} It's safe to pick the file again.` });
    }
    setProgress(null);
  }

  return (
    <div className="text-center">
      <label className={`${buttonClass("primary")} ${progress ? "pointer-events-none opacity-60" : "cursor-pointer"}`}>
        {progress ?? "Pick the file"}
        <input
          type="file"
          accept=".json,application/json"
          className="sr-only"
          disabled={progress !== null}
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void load(file);
          }}
        />
      </label>
      {progress && <p className="mt-2 text-xs text-[#6b705c]">Keep this page open</p>}
      {result && <p className={`mt-3 text-sm font-semibold ${result.ok ? "text-green-700" : "text-red-700"}`}>{result.text}</p>}
    </div>
  );
}
