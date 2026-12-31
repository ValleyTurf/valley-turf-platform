"use client";

import Link from "@/app/components/Link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { CARD, CardRow, Panel } from "@/app/components/Cards";
import { buttonClass } from "@/app/components/ui";
import { formatCurrency } from "@/lib/format";
import type { NeedsSource, SpendRuleRow } from "@/lib/marketingReturn";
import { addSpendRule, removeSpendRule, setMissingReferralSource } from "@/lib/referralSourceActions";

type Option = { value: string; label: string };

const SELECT =
  "w-full rounded-lg border border-[#d9d4c6] bg-white px-2 py-1.5 text-xs font-semibold outline-none focus:border-[#d4af37]";
const FIRST = 6;

function SourcePicker({ label, prompt, options, onPick }: { label: string; prompt: string; options: Option[]; onPick: (value: string) => void }) {
  return (
    <select aria-label={label} value="" onChange={(e) => onPick(e.target.value)} className={SELECT}>
      <option value="" disabled>
        {prompt}
      </option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}

// New customers nobody recorded a source for. Each card leaves as soon as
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

  return (
    <Panel
      title={`No Source Yet (${left.length})`}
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
      {left.length === 0 && (
        <p className="rounded-xl bg-green-50 px-3 py-4 text-sm text-green-800">Every new customer has a source.</p>
      )}
      {(showAll ? left : left.slice(0, FIRST)).map((c) => (
        <div key={c.clientId} className={CARD}>
          <CardRow
            title={
              <Link href={`/customers/${encodeURIComponent(c.clientId)}`} className="hover:underline">
                {c.name}
              </Link>
            }
            sub={c.city ?? "No city on file"}
            value={formatCurrency(c.revenue)}
          />
          <div className="px-3 pb-2.5">
            <SourcePicker
              label={`How ${c.name} heard about us`}
              prompt="How did they hear about us?"
              options={options}
              onPick={(value) => pick(c.clientId, value)}
            />
            {errors[c.clientId] && <p className="mt-1 text-xs font-semibold text-red-700">{errors[c.clientId]}</p>}
          </div>
        </div>
      ))}
      {!showAll && left.length > FIRST && (
        <button type="button" onClick={() => setShowAll(true)} className={`w-full ${buttonClass("ghost", "sm")}`}>
          Show all {left.length}
        </button>
      )}
    </Panel>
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

  return (
    <Panel title="Where Spend Goes" className={isPending ? "opacity-60" : ""}>
      {error && <p className="text-sm font-semibold text-red-700">{error}</p>}
      {unmatched.length === 0 && rules.length === 0 && (
        <p className="rounded-xl bg-[#f7f6f1] px-3 py-4 text-sm text-[#6b705c]">No marketing spend in this timeframe.</p>
      )}
      {unmatched.map((v) => (
        <div key={v.vendor} className={CARD}>
          <CardRow title={v.vendor} sub="Not matched to a channel" value={formatCurrency(v.amount)} />
          <div className="px-3 pb-2.5">
            <SourcePicker
              label={`Channel for ${v.vendor}`}
              prompt="Which channel is this for?"
              options={options}
              onPick={(value) => run(() => addSpendRule(v.vendor, value))}
            />
          </div>
        </div>
      ))}
      {rules.map((r) => (
        <div key={r.id} className={CARD}>
          <CardRow
            title={r.vendor}
            sub={[`${Math.round(r.share * 100)}% to ${labels[r.channel] ?? r.channel}`, ruleDates(r)].filter(Boolean).join(", ")}
            value={
              <button
                type="button"
                disabled={isPending}
                onClick={() => run(() => removeSpendRule(r.id))}
                className="text-xs font-bold text-[#6b705c] hover:underline"
              >
                Remove
              </button>
            }
          />
        </div>
      ))}
    </Panel>
  );
}
