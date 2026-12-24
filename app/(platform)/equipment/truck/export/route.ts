import { NextResponse } from "next/server";
import { phoenixToday } from "@/lib/phoenixDate";
import { getCurrentUser } from "@/lib/currentUser";
import { loadMileageEntries } from "@/lib/mileageLog";
import { mileageCsv } from "@/lib/mileageLogic";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user || user.role !== "admin") {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const year = Number(new URL(request.url).searchParams.get("year")) || Number(phoenixToday().slice(0, 4));
  const entries = (await loadMileageEntries(year)).sort((a, b) => a.trip_date.localeCompare(b.trip_date));

  const csv = mileageCsv(
    entries.map((e) => ({
      tripDate: e.trip_date,
      kind: e.kind,
      miles: e.miles,
      purpose: e.purpose,
      description: e.description,
      incomplete: e.incomplete,
    }))
  );

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="mileage-log-${year}.csv"`,
    },
  });
}
