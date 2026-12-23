"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { buttonClass } from "@/app/components/ui";
import type { TipLine } from "@/lib/tipYear";
import { setTipPeople } from "./actions";

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });
const shortDay = (day: string) =>
  day
    ? new Date(`${day}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
    : "-";

export default function AssignTips({
  lines,
  users,
}: {
  lines: TipLine[];
  users: { id: string; name: string; active: boolean }[];
}) {
  const router = useRouter();
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [people, setPeople] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const flip = (set: Set<string>, id: string) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    return next;
  };
  const chosen = lines.filter((l) => picked.has(l.paymentId));
  const months = [...new Set(lines.map((l) => l.date.slice(0, 7)))];
  const monthName = (m: string) =>
    new Date(`${m}-15T12:00:00Z`).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });

  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5 border-b border-[#f0ece2] px-5 py-3">
        <button
          type="button"
          onClick={() => setPicked(picked.size === lines.length ? new Set() : new Set(lines.map((l) => l.paymentId)))}
          className={buttonClass("secondary", "sm")}
        >
          {picked.size === lines.length ? "Clear" : "Pick all"}
        </button>
        {months.map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => setPicked(new Set([...picked, ...lines.filter((l) => l.date.startsWith(m)).map((l) => l.paymentId)]))}
            className="rounded-full border border-[#d9d4c6] bg-white px-3 py-1 text-xs font-semibold hover:border-[#174734]"
          >
            {monthName(m)}
          </button>
        ))}
      </div>

      <ul className="max-h-[28rem] divide-y divide-[#f0ece2] overflow-y-auto">
        {lines.map((line) => (
          <li key={line.paymentId}>
            <label className="flex cursor-pointer items-center gap-3 px-5 py-2.5 text-sm hover:bg-[#faf9f4]">
              <input
                type="checkbox"
                checked={picked.has(line.paymentId)}
                onChange={() => setPicked(flip(picked, line.paymentId))}
                className="h-4 w-4 accent-[#174734]"
              />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{line.customer}</span>
                <span className="block text-xs text-[#6b705c]">
                  Paid {shortDay(line.date)}
                  {line.invoiceNumber ? ` · #${line.invoiceNumber}` : ""}
                  {line.visitDate ? ` · visit ${shortDay(line.visitDate)}` : ""}
                </span>
              </span>
              <span className="font-semibold tabular-nums">{money(line.amount)}</span>
            </label>
          </li>
        ))}
      </ul>

      <div className="space-y-3 border-t border-[#f0ece2] bg-[#faf9f4] px-5 py-4">
        <p className="text-sm font-semibold">
          {chosen.length === 0
            ? "Pick tips above, then who got them"
            : `${chosen.length} tip${chosen.length === 1 ? "" : "s"}, ${money(chosen.reduce((t, l) => t + l.amount, 0))}. Who got them?`}
        </p>
        <div className="flex flex-wrap gap-2">
          {users.map((u) => (
            <button
              key={u.id}
              type="button"
              aria-pressed={people.has(u.id)}
              onClick={() => setPeople(flip(people, u.id))}
              className={`rounded-full px-3 py-1.5 text-sm font-semibold transition ${
                people.has(u.id)
                  ? "bg-[#174734] text-white"
                  : "border border-[#d9d4c6] bg-white text-[#174734] hover:border-[#174734]"
              }`}
            >
              {u.name}
            </button>
          ))}
        </div>
        {people.size > 1 && <p className="text-xs text-[#6b705c]">Each tip is split evenly between them.</p>}
        {error && <p className="text-sm font-semibold text-red-700">{error}</p>}
        <button
          type="button"
          disabled={pending || chosen.length === 0 || people.size === 0}
          onClick={() =>
            startTransition(async () => {
              setError(null);
              const result = await setTipPeople(chosen.map((l) => l.paymentId), [...people]);
              if (result.error) setError(result.error);
              else {
                setPicked(new Set());
                router.refresh();
              }
            })
          }
          className={buttonClass("primary")}
        >
          {pending ? "Saving..." : "Save"}
        </button>
      </div>
    </div>
  );
}

export function UndoTip({ paymentId }: { paymentId: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() =>
        startTransition(async () => {
          const result = await setTipPeople([paymentId], []);
          if (result.error) setError(result.error);
          else router.refresh();
        })
      }
      className="text-xs font-semibold text-[#9c7a20] hover:underline disabled:opacity-60"
    >
      {error ?? (pending ? "..." : "Undo")}
    </button>
  );
}
