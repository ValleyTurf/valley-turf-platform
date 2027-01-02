"use client";

// The Send Later button: 9 tomorrow, 9 on Monday, or any day and time. Times
// are Phoenix's, wherever the phone is.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { buttonClass } from "@/app/components/ui";
import { fromPhoenixInput, quickTimes } from "@/lib/sendLaterLogic";

export default function LaterMenu({
  disabled,
  size = "sm",
  children,
  onPick,
}: {
  disabled: boolean;
  size?: "sm" | "md";
  // Shown above the times.
  children?: ReactNode;
  onPick: (sendAt: string) => void;
}) {
  const [times, setTimes] = useState<ReturnType<typeof quickTimes> | null>(null);
  const [custom, setCustom] = useState<string | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!times) return;
    const close = (event: MouseEvent) => {
      if (!box.current?.contains(event.target as Node)) setTimes(null);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [times]);

  const pick = (sendAt: string) => {
    setTimes(null);
    setCustom(null);
    onPick(sendAt);
  };
  const choice =
    "flex w-full items-center justify-between gap-6 border-b border-[#eee9dc] px-4 py-2.5 text-left text-sm last:border-b-0 hover:bg-[#fbfaf6]";

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-expanded={times !== null}
        onClick={() => {
          setCustom(null);
          setTimes(times ? null : quickTimes(new Date()));
        }}
        className={`${buttonClass("secondary", size)} ${size === "sm" ? "max-sm:px-2.5" : ""}`}
      >
        Send Later
      </button>
      {times && (
        <div className="absolute left-0 top-full z-20 mt-1.5 w-64 overflow-hidden rounded-xl border border-[#d9d4c6] bg-white shadow-xl sm:left-auto sm:right-0">
          {children}
          {times.map((time) => (
            <button key={time.label} type="button" onClick={() => pick(time.at)} className={choice}>
              {time.label} <b>9:00 AM</b>
            </button>
          ))}
          {custom === null ? (
            <button type="button" onClick={() => setCustom("")} className={choice}>
              Pick a day and time
            </button>
          ) : (
            <div className="flex gap-2 p-3">
              <input
                type="datetime-local"
                autoFocus
                value={custom}
                onChange={(event) => setCustom(event.target.value)}
                aria-label="Day and time"
                className="min-w-0 flex-1 rounded-lg border border-[#d9d4c6] px-2 py-1.5 text-sm"
              />
              <button
                type="button"
                disabled={!fromPhoenixInput(custom)}
                onClick={() => {
                  const at = fromPhoenixInput(custom);
                  if (at) pick(at);
                }}
                className={buttonClass("primary", "sm")}
              >
                Set
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
