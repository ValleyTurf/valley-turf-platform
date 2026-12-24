"use client";

import { useState, useTransition } from "react";
import { buttonClass } from "@/app/components/ui";
import { backUpNow } from "./actions";

export default function BackupNow() {
  const [pending, start] = useTransition();
  const [result, setResult] = useState<{ ok: boolean; message: string } | null>(null);
  return (
    <div>
      <button
        type="button"
        disabled={pending}
        onClick={() => start(async () => setResult(await backUpNow()))}
        className={buttonClass("primary")}
      >
        {pending ? "Backing up..." : "Back up now"}
      </button>
      {result && (
        <p role="status" className={`mt-2 text-sm font-semibold ${result.ok ? "text-green-700" : "text-red-700"}`}>
          {result.message}
        </p>
      )}
    </div>
  );
}
