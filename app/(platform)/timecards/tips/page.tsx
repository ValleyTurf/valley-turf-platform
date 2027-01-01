export const dynamic = "force-dynamic";
export const revalidate = 0;

// Tips by Year (Ryan, 2026-12-22): each person's tips for the year, for
// the separate tip line on 2026 W-2s (box 12 code TP), plus a place to
// say who got the tips that have no crew on the visit. Manager/admin only
// through /timecards in lib/permissionRules.ts; checked again here.
import Link from "@/app/components/Link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/currentUser";
import { getPhoenixTodayKey } from "@/lib/payPeriods";
import { loadTipYear } from "@/lib/tipYear";
import { Badge, Card, PageHeader, PageShell, StatTile, buttonClass } from "@/app/components/ui";
import AssignTips, { UndoTip } from "./AssignTips";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

export default async function TipsByYearPage({ searchParams }: { searchParams: Promise<{ year?: string }> }) {
  const user = await getCurrentUser();
  if (!user || user.role === "staff") redirect("/timeclock");

  const thisYear = Number(getPhoenixTodayKey().slice(0, 4));
  const asked = Number((await searchParams).year);
  const year = Number.isInteger(asked) && asked >= 2025 && asked <= thisYear ? asked : thisYear;
  const view = await loadTipYear(year);

  return (
    <PageShell maxWidth="max-w-[1800px]">
      <PageHeader
        kicker="Operations"
        title="Tips by Year"
        actions={
          <>
            {Array.from({ length: thisYear - 2025 + 1 }, (_, i) => 2025 + i).map((y) => (
              <Link key={y} href={`/timecards/tips?year=${y}`} className={buttonClass(y === year ? "primary" : "secondary", "sm")}>
                {y}
              </Link>
            ))}
            <a href={`/api/timecards/tips-export?year=${year}`} className={buttonClass("secondary", "sm")}>
              Export CSV
            </a>
            <Link href="/crew-status" className={buttonClass("secondary", "sm")}>
              Crew
            </Link>
          </>
        }
      />

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <StatTile center label={`Tips in ${year}`} value={money(view.total)} icon="hand-coins" />
        <StatTile center label="Has a name on it" value={money(view.total - view.unassignedTotal)} icon="circle-check" tone="good" />
        <StatTile
          center
          label="Nobody yet"
          value={money(view.unassignedTotal)}
          icon="users"
          tone={view.unassignedTotal > 0 ? "warn" : "neutral"}
          hint={view.unassigned.length ? `${view.unassigned.length} tips` : undefined}
        />
      </section>

      <Card title="By person" icon="users" padded={false}>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-[#faf9f4] text-xs uppercase tracking-[0.06em] text-[#6b705c]">
              <tr>
                <th className="px-5 py-2 text-left font-semibold">Person</th>
                {MONTHS.map((m) => (
                  <th key={m} className="px-2 py-2 text-right font-semibold">{m}</th>
                ))}
                <th className="px-5 py-2 text-right font-semibold">Year</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#f0ece2]">
              {view.people.map((p) => (
                <tr key={p.name}>
                  <td className="whitespace-nowrap px-5 py-2 font-semibold">{p.name}</td>
                  {p.months.map((n, i) => (
                    <td key={MONTHS[i]} className="px-2 py-2 text-right tabular-nums">{n ? n.toFixed(2) : <span className="text-[#c9c5b7]">-</span>}</td>
                  ))}
                  <td className="px-5 py-2 text-right font-bold tabular-nums">{money(p.total)}</td>
                </tr>
              ))}
              <tr className="bg-[#faf9f4] font-semibold">
                <td className="whitespace-nowrap px-5 py-2">All tips paid</td>
                {view.monthTotals.map((n, i) => (
                  <td key={MONTHS[i]} className="px-2 py-2 text-right tabular-nums">{n ? n.toFixed(2) : "-"}</td>
                ))}
                <td className="px-5 py-2 text-right tabular-nums">{money(view.total)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </Card>

      {view.unassigned.length > 0 && (
        <Card title={`Tips with nobody on them (${view.unassigned.length})`} icon="hand-coins" padded={false}>
          <AssignTips key={view.unassigned.length} lines={view.unassigned} users={view.users} />
        </Card>
      )}

      {view.handSet.length > 0 && (
        <Card title={`Set by hand (${view.handSet.length})`} icon="circle-check" padded={false}>
          <ul className="max-h-96 divide-y divide-[#f0ece2] overflow-y-auto">
            {view.handSet.map((line) => (
              <li key={line.paymentId} className="flex items-center gap-3 px-5 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{line.customer}</span>
                  <span className="text-xs text-[#6b705c]">{line.date}</span>
                </span>
                {line.people.map((name) => (
                  <Badge key={name} tone="info">{name}</Badge>
                ))}
                <span className="font-semibold tabular-nums">{money(line.amount)}</span>
                <UndoTip paymentId={line.paymentId} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </PageShell>
  );
}
