"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { buttonClass } from "@/app/components/ui";
import type { SavedMessage } from "@/lib/jobberMessagesLogic";
import { importMessages } from "./actions";

const AT_A_TIME = 500;

export default function ImportFile() {
  const router = useRouter();
  const [progress, setProgress] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  async function load(file: File) {
    setResult(null);
    setProgress("Reading the file");
    try {
      const messages = (JSON.parse(await file.text()) as { messages?: SavedMessage[] }).messages;
      if (!Array.isArray(messages) || messages.length === 0) throw new Error("That file isn't the Jobber messages.");
      for (let at = 0; at < messages.length; at += AT_A_TIME) {
        setProgress(`Saving ${at.toLocaleString("en-US")} of ${messages.length.toLocaleString("en-US")}`);
        const { error } = await importMessages(messages.slice(at, at + AT_A_TIME));
        if (error) throw new Error(error);
      }
      setResult({ ok: true, text: `All ${messages.length.toLocaleString("en-US")} messages are in.` });
      router.refresh();
    } catch (error) {
      const text = error instanceof SyntaxError ? "That file isn't the Jobber messages." : error instanceof Error ? error.message : "Lost the connection.";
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
