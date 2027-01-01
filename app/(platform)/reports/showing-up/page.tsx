export const dynamic = "force-dynamic";
export const revalidate = 0;

// How We're Showing Up (Ryan, 2026-12-26). Each tile is one way people
// find the business, the last four weeks against the four before, with a
// bar for each month. Details live on the page each tile opens.
import Link from "@/app/components/Link";
import { PageHeader, PageShell, buttonClass } from "@/app/components/ui";
import { ICONS, type IconName } from "@/app/components/icons";
import { direction, formatSpot } from "@/lib/mapRankingsLogic";
import { loadShowingUp, type Gauge } from "@/lib/showingUp";
import { judge, type MapTrend, type MonthValue, type Verdict } from "@/lib/showingUpLogic";
import ReviewRace from "./ReviewRace";

const LOOK: Record<Verdict, { mark: string; color: string }> = {
  better: { mark: "▲ ", color: "text-green-700" },
  worse: { mark: "▼ ", color: "text-red-700" },
  same: { mark: "", color: "text-[#6b705c]" },
  early: { mark: "", color: "text-[#6b705c]" },
};

const monthName = (month: string, style: "short" | "long") =>
  new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-US", {
    month: style,
    ...(style === "long" ? { year: "numeric" } : {}),
    timeZone: "UTC",
  });

const dayName = (day: string) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

type Tile = {
  title: string;
  icon: IconName;
  value: string;
  verdict: Verdict;
  change: string;
  months: MonthValue[];
  show: (value: number) => string;
  // Bar height, 0 to 1.
  height: (value: number, most: number) => number;
  href: string;
};

function counted(title: string, icon: IconName, gauge: Gauge | null, href: string): Tile | null {
  if (!gauge) return null;
  const verdict = judge(gauge.now, gauge.before);
  const before = (gauge.before ?? 0).toLocaleString("en-US");
  return {
    title,
    icon,
    value: gauge.now.toLocaleString("en-US"),
    verdict,
    change:
      gauge.before === null
        ? gauge.comparableOn
          ? `Too new to compare until ${dayName(gauge.comparableOn)}`
          : "Nothing yet"
        : verdict === "early"
        ? `${before} before, too few to call`
        : verdict === "same"
          ? `About the same as before (${before})`
          : `${before} the 4 weeks before`,
    months: gauge.months,
    show: (v) => v.toLocaleString("en-US"),
    height: (v, most) => v / most,
    href,
  };
}

function mapsTile(maps: MapTrend | null): Tile | null {
  if (!maps || maps.now === null) return null;
  const change = maps.before === null ? null : Number((maps.before - maps.now).toFixed(1));
  return {
    title: "Average spot on Google Maps",
    icon: "map",
    value: formatSpot(maps.now),
    verdict: change === null ? "early" : direction(change),
    change: change === null || maps.before === null ? "First scan" : `${formatSpot(maps.before)} last scan`,
    months: maps.months,
    show: (v) => `spot ${formatSpot(v)}`,
    // Number 1 is the tallest bar.
    height: (v) => (22 - v) / 21,
    href: "/reports/map-rankings",
  };
}

function GaugeCard({ tile }: { tile: Tile }) {
  const Icon = ICONS[tile.icon];
  const look = LOOK[tile.verdict];
  const known = tile.months.filter((m): m is { month: string; value: number } => m.value !== null);
  const most = Math.max(1, ...known.map((m) => m.value));
  const thisMonth = tile.months[tile.months.length - 1].month;
  return (
    <Link href={tile.href} className="block rounded-2xl border border-[#ece8dc] bg-white p-5 text-center shadow-sm transition hover:shadow-md">
      <p className="flex items-center justify-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#6b705c]">
        <Icon size={14} strokeWidth={2} />
        {tile.title}
      </p>
      <p className="mt-2 text-4xl font-bold tabular-nums text-[#174734]">{tile.value}</p>
      <p className={`mt-1 text-sm font-semibold ${look.color}`}>
        {look.mark}
        {tile.change}
      </p>
      <div className="mt-4 flex h-20 items-end gap-1" role="img" aria-label={known.map((m) => `${monthName(m.month, "long")}: ${tile.show(m.value)}`).join(", ")}>
        {tile.months.map((m) => (
          <div key={m.month} className="flex h-full flex-1 items-end" title={m.value === null ? `${monthName(m.month, "long")}: not tracked yet` : `${monthName(m.month, "long")}: ${tile.show(m.value)}${m.month === thisMonth ? " so far" : ""}`}>
            <div
              className={`w-full rounded-t ${m.value === null ? "bg-[#f0ece2]" : m.month === thisMonth ? "bg-[#d4af37]" : "bg-[#174734]"}`}
              style={{ height: m.value === null ? 2 : `${Math.max(3, tile.height(m.value, most) * 100)}%` }}
            />
          </div>
        ))}
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-[#9c9887]">
        <span>{monthName(tile.months[0].month, "short")}</span>
        <span>{monthName(thisMonth, "short")} so far</span>
      </div>
    </Link>
  );
}

export default async function ShowingUpPage() {
  const data = await loadShowingUp();
  const tiles = [
    mapsTile(data.maps),
    counted("Times you showed up on Google", "search", data.shown, "/reports/website"),
    counted("Clicks from Google to your site", "target", data.clicks, "/reports/website"),
    counted("Searches for your name", "users", data.byName, "/reports/website"),
    counted("New leads", "clipboard-list", data.leads, "/leads"),
    counted("Happy customers sent to Google", "star", data.happy, "/reports/reviews"),
  ].filter((t): t is Tile => t !== null);

  const up = tiles.filter((t) => t.verdict === "better").length;
  const down = tiles.filter((t) => t.verdict === "worse").length;
  const headline =
    tiles.every((t) => t.verdict === "early") ? "Too early to tell" : up + down === 0 ? "Holding steady" : up > down ? "Showing up more" : down > up ? "Showing up less" : "Mixed";

  return (
    <PageShell>
      <PageHeader
        kicker="Marketing"
        title="Website & SEO"
        actions={
          <>
            <Link href="/reports/website" className={buttonClass("secondary")}>
              Website & Speed
            </Link>
            <Link href="/reports/map-rankings" className={buttonClass("secondary")}>
              Map Rankings
            </Link>
          </>
        }
      />

      <section className="rounded-2xl border border-[#ece8dc] bg-white p-6 text-center shadow-sm">
        <h2 className="text-xs font-bold uppercase tracking-wide text-[#9c7a20]">How We&apos;re Showing Up</h2>
        <p className={`mt-1 text-3xl font-bold ${up > down ? "text-green-700" : down > up ? "text-red-700" : "text-[#174734]"}`}>{headline}</p>
        <p className="mt-1 text-sm text-[#6b705c]">
          {up} up, {down} down, {tiles.length - up - down} steady or too early, last 4 weeks against the 4 before
        </p>
      </section>

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {tiles.map((tile) => (
          <GaugeCard key={tile.title} tile={tile} />
        ))}
      </section>

      {!data.shown && (
        <p className="text-center text-sm text-[#6b705c]">
          Google search numbers aren&apos;t available right now.{" "}
          <Link href="/reports/website" className="font-semibold text-[#9c7a20] hover:underline">
            Check the connection
          </Link>
        </p>
      )}

      <ReviewRace ourId={data.ourId} rivals={data.rivals} watched={data.watched} />
    </PageShell>
  );
}
