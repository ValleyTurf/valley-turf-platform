// CSV of a year's tips by person and month (Timecards > Tips by Year).
export const dynamic = "force-dynamic";

import { NextResponse } from "next/server";
import { requireManager } from "@/lib/currentUser";
import { rowsToCsv } from "@/lib/csv";
import { loadTipYear } from "@/lib/tipYear";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export async function GET(request: Request) {
  try {
    await requireManager();
  } catch {
    return NextResponse.json({ error: "Manager access required." }, { status: 403 });
  }
  const year = Number(new URL(request.url).searchParams.get("year"));
  if (!Number.isInteger(year) || year < 2020 || year > 2100) {
    return NextResponse.json({ error: "Pick a year." }, { status: 400 });
  }

  const view = await loadTipYear(year);
  const row = (person: string, months: number[], total: number) => ({
    person,
    ...Object.fromEntries(MONTHS.map((m, i) => [m, months[i].toFixed(2)])),
    total: total.toFixed(2),
  });
  const rows: Record<string, string>[] = view.people.map((p) => row(p.name, p.months, p.total));
  if (view.unassigned.length > 0) {
    const months = Array.from({ length: 12 }, () => 0);
    for (const line of view.unassigned) months[Number(line.date.slice(5, 7)) - 1] += line.amount;
    rows.push(row("NOT ASSIGNED YET", months, view.unassignedTotal));
  }

  return new NextResponse(rowsToCsv(rows), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="tips-by-person-${year}.csv"`,
    },
  });
}
