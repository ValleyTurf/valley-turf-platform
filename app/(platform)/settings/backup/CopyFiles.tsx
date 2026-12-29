"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { buttonClass } from "@/app/components/ui";
import { copyMoreFiles } from "./actions";

const count = (n: number) => n.toLocaleString("en-US");

// Copies everything that's waiting, a short stretch at a time, so it can be
// stopped. The nightly job picks up whatever is left.
export default function CopyFiles({ waiting }: { waiting: number }) {
  const router = useRouter();
  const [copied, setCopied] = useState<number | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const stop = useRef(false);
  const running = copied !== null;

  async function run() {
    stop.current = false;
    setMessage(null);
    setCopied(0);
    let total = 0;
    let text = "";
    let ok = true;
    for (;;) {
      const result = await copyMoreFiles().catch(() => ({ copied: 0, failed: 0, error: "Lost the connection. It's safe to start again." }));
      total += result.copied;
      setCopied(total);
      if (result.error) {
        ok = false;
        text = result.error;
        break;
      }
      if (result.copied === 0) {
        ok = result.failed === 0;
        text = ok ? `${count(total)} copied. Everything is in Google Drive.` : `${count(total)} copied. ${count(result.failed)} couldn't be read.`;
        break;
      }
      if (stop.current) {
        text = `${count(total)} copied. The rest go overnight.`;
        break;
      }
    }
    setCopied(null);
    setMessage({ ok, text });
    router.refresh();
  }

  return (
    <div className="mt-4">
      {running ? (
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm font-semibold">
            Copied {count(copied)} of {count(waiting)}. Keep this page open.
          </p>
          <button type="button" onClick={() => (stop.current = true)} className={buttonClass("secondary", "sm")}>
            Stop
          </button>
        </div>
      ) : (
        waiting > 0 && (
          <button type="button" onClick={run} className={buttonClass("primary")}>
            Copy them now
          </button>
        )
      )}
      {message && (
        <p role="status" className={`mt-2 text-sm font-semibold ${message.ok ? "text-green-700" : "text-red-700"}`}>
          {message.text}
        </p>
      )}
    </div>
  );
}
