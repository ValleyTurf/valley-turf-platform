"use client";

import Link from "@/app/components/Link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Card, buttonClass } from "@/app/components/ui";
import { formatCurrency } from "@/lib/format";
import type { NeedsSource, SpendRuleRow } from "@/lib/marketingReturn";
import { addSpendRule, removeSpendRule, setMissingReferralSource } from "@/lib/referralSourceActions";

type Option = { value: string; label: string };

const SELECT =
  "w-full rounded-lg border border-[#d9d4c6] bg-white px-3 py-2 text-sm outline-none focus:border-[#d4af37] sm:w-56";
const FIRST = 10;

function SourcePicker({ label, options, onPick }: { label: string; options: Option[]; onPick: (value: string) => void }) {
  return (
    <select aria-label={label} value="" onChange={(e) => onPick(e.target.value)} className={SELECT}>
      <option value="" disabled>
        Pick one
      </option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

// New customers nobody recorded a source for. Each row leaves as soon as
// one is picked; the totals above catch up on "Update totals".
export function NeedsSourceList({ customers, options }: { customers: NeedsSource[]; options: Option[] }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [done, setDone] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [showAll, setShowAll] = useState(false);

  const left = customers.filter((c) => !done.has(c.clientId));
  const saved = customers.length - left.length;

  async function pick(clientId: string, value: string) {
    setDone((now) => new Set([...now, clientId]));
    let error: string | null;
    try {
      error = (await setMissingReferralSource(clientId, value)).error;
    } catch {
      error = "Couldn't save. Try again.";
    }
    if (error) {
      const message = error;
      setDone((now) => new Set([...now].filter((id) => id !== clientId)));
      setErrors((now) => ({ ...now, [clientId]: message }));
    }
  }

  if (customers.length === 0) return null;

  return (
    <Card
      title={`New customers with no source (${left.length})`}
      padded={false}
      actions={
        saved > 0 ? (
          <button
            type="button"
            disabled={isPending}
            onClick={() => startTransition(() => router.refresh())}
            className={buttonClass("secondary", "sm")}
          >
            {isPending ? "Updating" : "Update totals"}
          </button>
        ) : undefined
      }
    >
      {left.length === 0 ? (
        <p className="p-5 text-sm text-[#6b705c]">All done.</p>
      ) : (
        <ul className="divide-y divide-[#f0ece2]">
          {(showAll ? left : left.slice(0, FIRST)).map((c) => (
            <li key={c.clientId} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <Link href={`/customers/${encodeURIComponent(c.clientId)}`} className="font-semibold hover:underline">
                  {c.name}
                </Link>
                <p className="text-xs text-[#6b705c]">
                  {[c.city, `${formatCurrency(c.revenue)} so far`].filter(Boolean).join(", ")}
                </p>
                {errors[c.clientId] && <p className="text-xs font-semibold text-red-700">{errors[c.clientId]}</p>}
              </div>
              <SourcePicker
                label={`How ${c.name} heard about us`}
                options={options}
                onPick={(value) => pick(c.clientId, value)}
              />
            </li>
          ))}
        </ul>
      )}
      {!showAll && left.length > FIRST && (
        <div className="border-t border-[#f0ece2] p-3 text-center">
          <button type="button" onClick={() => setShowAll(true)} className={buttonClass("ghost", "sm")}>
            Show all {left.length}
          </button>
        </div>
      )}
    </Card>
  );
}

const day = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });

function ruleDates(rule: SpendRuleRow): string {
  if (rule.startsOn && rule.endsOn) return `${day(rule.startsOn)} to ${day(rule.endsOn)}`;
  if (rule.startsOn) return `since ${day(rule.startsOn)}`;
  if (rule.endsOn) return `through ${day(rule.endsOn)}`;
  return "";
}

export function SpendMatching({
  unmatched,
  rules,
  options,
  labels,
}: {
  unmatched: { vendor: string; amount: number }[];
  rules: SpendRuleRow[];
  options: Option[];
  labels: Record<string, string>;
}) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const run = (save: () => Promise<{ error: string | null }>) =>
    startTransition(async () => {
      try {
        setError((await save()).error);
      } catch {
        setError("Couldn't save. Try again.");
      }
    });

  if (unmatched.length === 0 && rules.length === 0) return null;

  return (
    <Card title="Where marketing spend goes" padded={false} className={isPending ? "opacity-60" : ""}>
      {error && <p className="px-5 pt-3 text-sm font-semibold text-red-700">{error}</p>}
      <ul className="divide-y divide-[#f0ece2]">
        {unmatched.map((v) => (
          <li key={v.vendor} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm">
              <span className="font-semibold">{v.vendor}</span>{" "}
              <span className="text-[#6b705c]">{formatCurrency(v.amount)}, not matched</span>
            </p>
            <SourcePicker
              label={`Channel for ${v.vendor}`}
              options={options}
              onPick={(value) => run(() => addSpendRule(v.vendor, value))}
            />
          </li>
        ))}
        {rules.map((r) => (
          <li key={r.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
            <p>
              <span className="font-semibold">{r.vendor}</span>{" "}
              <span className="text-[#6b705c]">
                {[`${Math.round(r.share * 100)}% to ${labels[r.channel] ?? r.channel}`, ruleDates(r)].filter(Boolean).join(", ")}
              </span>
            </p>
            <button
              type="button"
              disabled={isPending}
              onClick={() => run(() => removeSpendRule(r.id))}
              className={buttonClass("ghost", "sm")}
            >
              Remove
            </button>
          </li>
        ))}
      </ul>
    </Card>
  );
}
