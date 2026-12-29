// What was on a customer's invoices or quotes from before this app. Shows nothing
// for customers without any.
import { formatCurrencyPrecise, formatDateOnly, toNumber } from "@/lib/format";
import { loadEarlierRecords } from "@/lib/earlierRecords";

export default async function EarlierRecords({ clientId, kind }: { clientId: string; kind: "invoice" | "quote" }) {
  const records = await loadEarlierRecords(clientId, kind);
  if (records.length === 0) return null;

  return (
    <section className="rounded-2xl bg-white p-5 shadow">
      <h2 className="text-lg font-bold">
        {kind === "invoice" ? "Earlier Invoices" : "Earlier Quotes"} ({records.length})
      </h2>
      <div className="mt-3 grid max-h-[500px] items-start gap-2 overflow-y-auto pr-1 lg:grid-cols-2 min-[106rem]:grid-cols-3">
        {records.map((r) => (
          <details key={r.id} className="rounded-xl bg-[#f7f6f1] px-3 py-2 text-sm">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
              <span className="min-w-0">
                <span className="block truncate font-bold">
                  #{r.number}
                  {r.title ? ` ${r.title}` : ""}
                </span>
                <span className="text-xs text-[#6b705c]">
                  {[r.sent_on ? formatDateOnly(r.sent_on) : null, r.status].filter(Boolean).join(" · ")}
                </span>
              </span>
              <span className="shrink-0 font-bold">{formatCurrencyPrecise(r.total)}</span>
            </summary>
            <ul className="mt-2 space-y-1 border-t border-[#e7e2d5] pt-2">
              {r.items.map((item, i) => (
                <li key={i} className="flex justify-between gap-3">
                  <span>{item.name}</span>
                  <span className="shrink-0 tabular-nums">{formatCurrencyPrecise(item.price)}</span>
                </li>
              ))}
              {toNumber(r.discount) > 0 && (
                <li className="flex justify-between gap-3 text-[#6b705c]">
                  <span>Discount</span>
                  <span className="tabular-nums">-{formatCurrencyPrecise(r.discount)}</span>
                </li>
              )}
            </ul>
            {(r.turf_size || r.closed_on || r.notes) && (
              <p className="mt-2 whitespace-pre-wrap text-xs text-[#6b705c]">
                {[
                  r.turf_size ? `Turf ${r.turf_size} sq ft` : null,
                  r.closed_on ? `${kind === "invoice" ? "Paid" : "Approved"} ${formatDateOnly(r.closed_on)}` : null,
                  r.notes,
                ]
                  .filter(Boolean)
                  .join("\n")}
              </p>
            )}
          </details>
        ))}
      </div>
    </section>
  );
}
