// The year-end books as files for the tax package.
import "server-only";
import { rowsToCsv } from "@/lib/csv";
import type { ZipEntry } from "@/lib/zip";
import { loadYearEndBooks, yearEndReady, FIRST_BOOKS_YEAR } from "@/lib/yearEnd";
import {
  ASSET_GROUPS,
  bookValue,
  depreciationInYear,
  GROUP_LABEL,
  LIABILITY_GROUPS,
  sheetTotals,
} from "@/lib/yearEndLogic";

const money = (value: number) => value.toFixed(2);

export async function yearEndFiles(year: number): Promise<{ entries: ZipEntry[]; readme: string[] }> {
  if (year < FIRST_BOOKS_YEAR || !(await yearEndReady())) return { entries: [], readme: [] };

  const books = await loadYearEndBooks(year);
  // A saved year end wins over a fresh calculation, so the accountant's
  // copy matches what was signed off on.
  const lines = books.saved?.lines ?? books.lines;
  const totals = sheetTotals(lines);
  const asOf = books.asOf;

  const sheet = [
    ...[...ASSET_GROUPS, ...LIABILITY_GROUPS].flatMap((group) =>
      lines
        .filter((l) => l.group === group)
        .map((l) => ({
          section: ASSET_GROUPS.includes(group) ? "Assets" : "Liabilities",
          type: GROUP_LABEL[group],
          item: l.label,
          amount: money(l.amount),
        }))
    ),
    { section: "Assets", type: "Total", item: "Total assets", amount: money(totals.assets) },
    { section: "Liabilities", type: "Total", item: "Total liabilities", amount: money(totals.liabilities) },
    { section: "Equity", type: "Total", item: "Owners' equity", amount: money(totals.equity) },
  ];

  const changes = books.walk
    ? [
        { item: `Owners' equity ${books.opening?.asOf}`, amount: money(books.opening?.equity ?? 0) },
        ...books.walk.steps.map((s) => ({ item: s.label, amount: money(s.amount) })),
        { item: "Not explained", amount: money(books.walk.unexplained) },
        { item: `Owners' equity ${asOf}`, amount: money(books.totals.equity) },
      ]
    : [];

  const ownerName = new Map(books.owners.map((o) => [o.id, o.name]));
  const draws = [...books.ownerEntries]
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((e) => ({
      date: e.date,
      owner: (e.ownerId && ownerName.get(e.ownerId)) || "Not set",
      type: e.type === "owner_draw" ? "Draw" : "Contribution",
      amount: money(e.type === "owner_draw" ? e.amount : -e.amount),
      description: e.text,
    }));

  const equipment = books.equipment
    .filter((e) => e.purchasedOn <= asOf)
    .map((e) => ({
      item: e.name,
      bought: e.purchasedOn,
      cost: money(e.cost),
      years: e.lifeYears,
      [`depreciation_${year}`]: money(depreciationInYear(e, year, asOf)),
      book_value: money(bookValue(e, asOf)),
      sold: e.soldOn ?? "",
      sold_for: e.soldFor === null ? "" : money(e.soldFor),
      also_in_expenses: e.inExpenses ? "yes" : "no",
      notes: e.notes ?? "",
    }));

  const file = (name: string, rows: Record<string, unknown>[], header: string): ZipEntry => ({
    name,
    data: Buffer.from(rows.length > 0 ? rowsToCsv(rows) : `${header}\n`),
  });

  const readme = [
    `Year-end books, as of ${asOf}`,
    "  balance-sheet.csv              What the business owns, owes and what is left.",
    "  equity-changes.csv             How owners' equity moved over the year.",
    "  owner-draws.csv                Draws and contributions, by owner.",
    "  equipment.csv                  Equipment and vehicles, straight-line book value.",
    "  Depreciation here is for these books only. Tax depreciation is up to you.",
    "  Items marked also_in_expenses are in the expense files too. Deduct them once.",
  ];
  if (!books.opening) {
    readme.push(`  equity-changes.csv is empty: no balances were entered for ${year - 1}-12-31.`);
  } else if (books.walk && Math.abs(books.walk.unexplained) >= 1) {
    readme.push(`  $${money(books.walk.unexplained)} of the change in equity is not explained yet.`);
  }
  if (books.unassignedDraws || books.unassignedContributions) {
    readme.push("  Some draws or contributions do not have an owner picked yet.");
  }
  if (books.accountsWithNoBalance.length > 0) {
    readme.push(`  Left out, no balance on file: ${books.accountsWithNoBalance.join(", ")}.`);
  }
  if (books.stripeError) readme.push("  Money held by Stripe could not be read and is left out.");

  return {
    entries: [
      file("balance-sheet.csv", sheet, "section,type,item,amount"),
      file("equity-changes.csv", changes, "item,amount"),
      file("owner-draws.csv", draws, "date,owner,type,amount,description"),
      file("equipment.csv", equipment, "item,bought,cost,years,depreciation,book_value,sold,sold_for,also_in_expenses,notes"),
    ],
    readme,
  };
}
