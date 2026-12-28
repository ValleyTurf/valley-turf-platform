export const dynamic = "force-dynamic";
export const revalidate = 0;
export const maxDuration = 60;

// Year-End Books (Ryan, 2026-12-24): the balance sheet, the equipment list
// and draws by owner. Loader: lib/yearEnd.ts.
import Link from "@/app/components/Link";
import type { ReactNode } from "react";
import { Badge, buttonClass, Card, EmptyState, PageHeader, PageShell, StatTile } from "@/app/components/ui";
import ConfirmSubmitButton from "@/app/components/ConfirmSubmitButton";
import { formatCurrencyPrecise as money, formatDateOnly } from "@/lib/format";
import {
  FIRST_BOOKS_YEAR,
  knownOnDay,
  loadYearEndBooks,
  phoenixToday,
  yearEndReady,
  type OwnerEntry,
  type YearEndBooks,
} from "@/lib/yearEnd";
import {
  ASSET_GROUPS,
  bookValue,
  defaultBooksYear,
  depreciationInYear,
  evenUp,
  GROUP_LABEL,
  LIABILITY_GROUPS,
  type SheetGroup,
  type SheetLine,
} from "@/lib/yearEndLogic";
import {
  addEquipment,
  addSheetItem,
  markEquipmentSold,
  removeEquipment,
  removeSheetItem,
  saveStartingNumbers,
  saveYearEnd,
  setAccountOnSheet,
} from "./actions";
import DocumentsTab from "./DocumentsTab";
import MovementSelect from "./MovementSelect";

type PageProps = { searchParams: Promise<{ year?: string; tab?: string; edit?: string }> };

const TABS = [
  { key: "sheet", label: "Balance Sheet" },
  { key: "owners", label: "Owner Draws" },
  { key: "equipment", label: "Equipment" },
  { key: "documents", label: "Documents" },
] as const;

const input =
  "mt-1 w-full rounded-lg border border-[#d9d4c6] bg-white px-3 py-2 text-sm outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20";
const label = "text-xs font-semibold text-[#6b705c]";
const linkStyle = "font-semibold underline decoration-[#d4af37] decoration-2 underline-offset-2";

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default async function YearEndPage({ searchParams }: PageProps) {
  const params = await searchParams;
  const today = phoenixToday();
  const thisYear = Number(today.slice(0, 4));
  const asked = Number(params.year);
  const year =
    Number.isInteger(asked) && asked >= FIRST_BOOKS_YEAR && asked <= thisYear
      ? asked
      : defaultBooksYear(today, FIRST_BOOKS_YEAR);
  const tab = TABS.find((t) => t.key === params.tab)?.key ?? "sheet";
  const years = Array.from({ length: thisYear - FIRST_BOOKS_YEAR + 1 }, (_, i) => thisYear - i);

  return (
    <PageShell maxWidth="max-w-[1800px]">
      <PageHeader
        kicker="Financial"
        title="Year-End Books"
        actions={
          <Link href={`/revenue/tax-package?year=${year}`} className={buttonClass("primary")}>
            Tax package
          </Link>
        }
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav className="flex flex-wrap gap-2">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={`/revenue/year-end?year=${year}&tab=${t.key}`}
              className={`rounded-full px-4 py-2 text-sm font-semibold ${
                tab === t.key ? "bg-[#174734] text-white" : "border border-[#d9d4c6] bg-white hover:border-[#174734]"
              }`}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        {years.length > 1 && tab !== "documents" && (
          <nav className="flex gap-2">
            {years.map((y) => (
              <Link
                key={y}
                href={`/revenue/year-end?year=${y}&tab=${tab}`}
                className={`rounded-full px-3 py-1.5 text-sm font-semibold ${
                  y === year ? "bg-[#eef4ee] text-[#174734]" : "text-[#6b705c] hover:text-[#174734]"
                }`}
              >
                {y}
              </Link>
            ))}
          </nav>
        )}
      </div>

      {tab === "documents" ? (
        <DocumentsTab thisYear={thisYear} defaultYear={year} />
      ) : (
        <BooksTab tab={tab} year={year} today={today} editStart={params.edit === "start"} />
      )}
    </PageShell>
  );
}

async function BooksTab({
  tab,
  year,
  today,
  editStart,
}: {
  tab: "sheet" | "owners" | "equipment";
  year: number;
  today: string;
  editStart: boolean;
}) {
  if (!(await yearEndReady())) {
    return <EmptyState icon="notebook-pen" title="Run migration 155 in Supabase first" />;
  }
  const books = await loadYearEndBooks(year);
  if (tab === "owners") return <OwnersTab books={books} />;
  if (tab === "equipment") return <EquipmentTab books={books} today={today} />;
  return <SheetTab books={books} editStart={editStart} />;
}

function Row({ name, amount, strong }: { name: ReactNode; amount: ReactNode; strong?: boolean }) {
  return (
    <div className={`flex items-baseline justify-between gap-4 py-1.5 text-sm ${strong ? "font-bold" : ""}`}>
      <span className="min-w-0">{name}</span>
      <span className="shrink-0 tabular-nums">{amount}</span>
    </div>
  );
}

function Side({ title, groups, lines, total }: { title: string; groups: SheetGroup[]; lines: SheetLine[]; total: number }) {
  return (
    <div>
      <h3 className="text-sm font-bold">{title}</h3>
      {groups.map((group) => {
        const rows = lines.filter((l) => l.group === group);
        if (rows.length === 0) return null;
        return (
          <div key={group} className="mt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-[#9c7a20]">{GROUP_LABEL[group]}</p>
            {rows.map((l, i) => (
              <Row key={`${l.label}-${i}`} name={l.label} amount={money(l.amount)} />
            ))}
          </div>
        );
      })}
      <div className="mt-3 border-t border-[#e7e2d5] pt-1.5">
        <Row name="Total" amount={money(total)} strong />
      </div>
    </div>
  );
}

function SheetTab({ books, editStart }: { books: YearEndBooks; editStart: boolean }) {
  const { totals, walk, opening } = books;
  const noOwner = books.ownerEntries.filter((e) => !e.ownerId).length;
  const needStart = !opening;
  const enteredStart = books.year === FIRST_BOOKS_YEAR && opening !== null;

  const todo: ReactNode[] = [];
  if (books.unreviewedBankRows > 0) {
    todo.push(
      <Link href="/reconciliation" className={linkStyle}>
        {plural(books.unreviewedBankRows, "bank transaction")} to review
      </Link>
    );
  }
  for (const a of books.offFromBank) {
    todo.push(
      <Link href={`/reconciliation/${a.id}`} className={linkStyle}>
        {a.name} is {money(a.by)} off from the bank
      </Link>
    );
  }
  for (const name of books.accountsWithNoBalance) {
    todo.push(
      <Link href="/reconciliation" className={linkStyle}>
        {name} has no starting balance, so it&apos;s left out
      </Link>
    );
  }
  if (noOwner > 0) {
    todo.push(
      <Link href={`/revenue/year-end?year=${books.year}&tab=owners`} className={linkStyle}>
        {plural(noOwner, "draw or contribution", "draws or contributions")} with no owner picked
      </Link>
    );
  }
  if (books.stripeError) todo.push("Stripe couldn't be reached, so money on its way is left out");

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile center label="What you own" value={money(totals.assets)} />
        <StatTile center label="What you owe" value={money(totals.liabilities)} />
        <StatTile center label="Owners' equity" value={money(totals.equity)} tone={totals.equity < 0 ? "bad" : "good"} />
      </div>

      {todo.length > 0 && (
        <Card title="Left to finish" icon="list-checks">
          <ul className="space-y-2 text-sm">
            {todo.map((item, i) => (
              <li key={i} className="flex gap-2">
                <span aria-hidden className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#d4af37]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {(needStart || (enteredStart && editStart)) && <StartingNumbers books={books} />}

      <Card
        title={`Balance sheet, ${formatDateOnly(books.asOf)}`}
        actions={
          books.yearOver ? (
            <form action={saveYearEnd}>
              <input type="hidden" name="year" value={books.year} />
              <button className={buttonClass(books.saved ? "secondary" : "primary", "sm")}>
                {books.saved ? "Save again" : `Save ${books.year}`}
              </button>
            </form>
          ) : undefined
        }
      >
        {books.saved && (
          <p className="mb-4 text-sm text-[#6b705c]">
            <Badge tone="good">Saved</Badge> {formatDateOnly(books.saved.savedAt.slice(0, 10))}
            {books.saved.savedByName ? ` by ${books.saved.savedByName}` : ""}, equity {money(books.saved.equity)}
            {Math.abs(books.saved.equity - totals.equity) >= 0.01 ? ". The books have changed since." : ""}
          </p>
        )}
        <div className="grid gap-8 md:grid-cols-2">
          <Side title="Own" groups={ASSET_GROUPS} lines={books.lines} total={totals.assets} />
          <Side title="Owe" groups={LIABILITY_GROUPS} lines={books.lines} total={totals.liabilities} />
        </div>
        <div className="mt-5 rounded-xl bg-[#f7f6f1] px-4 py-2">
          <Row name="Owners' equity" amount={money(totals.equity)} strong />
        </div>
      </Card>

      {walk && opening && (
        <Card
          title="How equity changed this year"
          actions={
            enteredStart && !editStart ? (
              <Link
                href={`/revenue/year-end?year=${books.year}&edit=start`}
                className={buttonClass("ghost", "sm")}
              >
                Edit starting numbers
              </Link>
            ) : undefined
          }
        >
          <Row name={`Equity on ${formatDateOnly(opening.asOf)}`} amount={money(opening.equity)} strong />
          {walk.steps.map((s) => (
            <Row key={s.label} name={s.label} amount={money(s.amount)} />
          ))}
          {Math.abs(walk.unexplained) >= 0.01 && (
            <Row
              name={<span className="font-semibold text-amber-700">Not explained yet</span>}
              amount={<span className="font-semibold text-amber-700">{money(walk.unexplained)}</span>}
            />
          )}
          <div className="mt-1 border-t border-[#e7e2d5]">
            <Row name={`Equity on ${formatDateOnly(books.asOf)}`} amount={money(totals.equity)} strong />
          </div>
        </Card>
      )}

      {books.loneTransfers.length > 0 && (
        <Card title={`Transfers with no other side (${books.loneTransfers.length})`} padded={false}>
          <ul className="divide-y divide-[#f0ece2]">
            {books.loneTransfers.map((t) => (
              <li key={t.id} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold">{t.text}</p>
                  <p className="text-xs text-[#6b705c]">
                    {formatDateOnly(t.date)} · {money(Math.abs(t.amount))} {t.amount < 0 ? "in" : "out"}
                  </p>
                </div>
                <MovementSelect expenseId={t.id} value="" owners={books.owners} moneyIn={t.amount < 0} />
              </li>
            ))}
          </ul>
        </Card>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <Card title="Accounts on the sheet" padded={false}>
          <ul className="divide-y divide-[#f0ece2]">
            {books.accounts.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold">
                    {a.name} {a.mask ? `...${a.mask}` : ""}
                  </p>
                  {!a.onSheet && <p className="text-xs text-[#6b705c]">Left off, not the business&apos;s</p>}
                </div>
                <form action={setAccountOnSheet.bind(null, a.id, !a.onSheet)}>
                  <button className={buttonClass("secondary", "sm")}>{a.onSheet ? "Leave off" : "Include"}</button>
                </form>
              </li>
            ))}
          </ul>
        </Card>

        <Card title="Anything else">
          {books.items.length > 0 && (
            <ul className="mb-4 divide-y divide-[#f0ece2]">
              {books.items.map((i) => (
                <li key={i.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0">
                    {i.name} <span className="text-[#6b705c]">({i.side === "asset" ? "own" : "owe"})</span>
                  </span>
                  <span className="flex shrink-0 items-center gap-2">
                    <span className="tabular-nums">{money(i.amount)}</span>
                    <form action={removeSheetItem.bind(null, i.id)}>
                      <button className={buttonClass("ghost", "sm")}>Remove</button>
                    </form>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <form action={addSheetItem} className="grid gap-3 sm:grid-cols-2">
            <input type="hidden" name="year" value={books.year} />
            <label className={`${label} sm:col-span-2`}>
              What is it
              <input name="name" required placeholder="Truck loan, cash on hand, payroll tax due" className={input} />
            </label>
            <label className={label}>
              Own or owe
              <select name="side" className={input}>
                <option value="liability">We owe it</option>
                <option value="asset">We own it</option>
              </select>
            </label>
            <label className={label}>
              Amount
              <input name="amount" type="number" step="0.01" min="0.01" required className={input} />
            </label>
            <button className={`${buttonClass("primary", "sm")} sm:col-span-2 sm:justify-self-start`}>Add</button>
          </form>
        </Card>
      </div>
    </>
  );
}

async function StartingNumbers({ books }: { books: YearEndBooks }) {
  const day = `${FIRST_BOOKS_YEAR - 1}-12-31`;
  const known = await knownOnDay(day);
  const current = (group: SheetGroup): number => {
    if (books.opening) return books.opening.lines.filter((l) => l.group === group).reduce((t, l) => t + l.amount, 0);
    if (group === "receivable") return known.receivable;
    if (group === "equipment") return known.equipment;
    return 0;
  };
  return (
    <Card title={`Starting numbers, ${formatDateOnly(day)}`}>
      <p className="text-sm text-[#6b705c]">
        From QuickBooks: Reports, Balance Sheet, as of {formatDateOnly(day)}. Skip any account you&apos;ve left off the
        sheet below.
      </p>
      <form action={saveStartingNumbers} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[...ASSET_GROUPS, ...LIABILITY_GROUPS].map((group) => (
          <label key={group} className={label}>
            {GROUP_LABEL[group]}
            <input
              name={group}
              type="number"
              step="0.01"
              required
              defaultValue={current(group).toFixed(2)}
              className={input}
            />
          </label>
        ))}
        <button className={`${buttonClass("primary")} self-end`}>Save</button>
      </form>
    </Card>
  );
}

function OwnersTab({ books }: { books: YearEndBooks }) {
  const due = evenUp(books.owners);
  const waiting = books.ownerEntries.filter((e) => !e.ownerId);
  const rest = books.ownerEntries.filter((e) => e.ownerId);
  const taken = books.owners.reduce((t, o) => t + o.draws, 0) + books.unassignedDraws;

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        {books.owners.map((o) => (
          <StatTile
            key={o.id}
            center
            label={`${o.name.split(" ")[0]} draws (${Math.round(o.share * 100)}% owner)`}
            value={money(o.draws)}
            hint={o.contributions > 0 ? `Put in ${money(o.contributions)}` : undefined}
          />
        ))}
      </div>

      {due.length > 0 && waiting.length === 0 && (
        <Card>
          <p className="text-sm">
            {due.map((d) => `${d.name.split(" ")[0]} is ${money(d.due)} behind`).join(", ")} for draws to match
            ownership. An S corp is expected to pay owners by their share, so ask your accountant about evening it up.
          </p>
        </Card>
      )}

      {waiting.length > 0 && <EntryList title={`Pick an owner (${waiting.length})`} entries={waiting} books={books} />}
      {rest.length > 0 && <EntryList title={`${books.year} draws and contributions`} entries={rest} books={books} />}

      {taken === 0 && books.ownerEntries.length === 0 && (
        <EmptyState
          icon="wallet"
          title={`No draws recorded in ${books.year}`}
          body="Set an entry's type to Owner Draw on Expenses and it shows up here."
          action={
            <Link href="/expenses" className={buttonClass("secondary")}>
              Go to Expenses
            </Link>
          }
        />
      )}
    </>
  );
}

function EntryList({ title, entries, books }: { title: string; entries: OwnerEntry[]; books: YearEndBooks }) {
  return (
    <Card title={title} padded={false}>
      <ul className="divide-y divide-[#f0ece2]">
        {entries.map((e) => {
          const draw = e.type === "owner_draw";
          return (
            <li key={e.id} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="min-w-0">
                <p className="break-words text-sm font-semibold">{e.text}</p>
                <p className="text-xs text-[#6b705c]">
                  {formatDateOnly(e.date)} · {money(draw ? e.amount : -e.amount)} {draw ? "draw" : "put in"}
                </p>
              </div>
              <MovementSelect
                expenseId={e.id}
                value={e.ownerId ? `${e.type}:${e.ownerId}` : ""}
                owners={books.owners}
                moneyIn={!draw}
              />
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function EquipmentTab({ books, today }: { books: YearEndBooks; today: string }) {
  const { equipment, asOf, year } = books;
  const owned = equipment.filter((e) => !e.soldOn);

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-3">
        <StatTile center label="Items owned" value={owned.length} />
        <StatTile center label="Paid for them" value={money(owned.reduce((t, e) => t + e.cost, 0))} />
        <StatTile center label="Worth on the books" value={money(equipment.reduce((t, e) => t + bookValue(e, asOf), 0))} />
      </div>

      {books.equipmentIdeas.length > 0 && (
        <Card title={`Bigger purchases in ${year}`} padded={false}>
          <ul className="divide-y divide-[#f0ece2]">
            {books.equipmentIdeas.map((e) => (
              <li key={e.id} className="flex flex-col gap-2 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="break-words text-sm font-semibold">{e.text}</p>
                  <p className="text-xs text-[#6b705c]">
                    {formatDateOnly(e.date)} · {money(e.amount)}
                  </p>
                </div>
                <form action={addEquipment} className="flex shrink-0 items-end gap-2">
                  <input type="hidden" name="expense_id" value={e.id} />
                  <input type="hidden" name="name" value={e.text} />
                  <input type="hidden" name="purchased_on" value={e.date} />
                  <input type="hidden" name="cost" value={e.amount} />
                  <label className={label}>
                    Years it lasts
                    <input name="life_years" type="number" min="1" max="40" defaultValue={5} className={`${input} block !w-20`} />
                  </label>
                  <button className={buttonClass("primary", "sm")}>Add</button>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {equipment.length > 0 && (
        <Card title="Equipment and vehicles" padded={false}>
          <ul className="divide-y divide-[#f0ece2]">
            {equipment.map((e) => (
              <li key={e.id} className="px-5 py-3">
                <details>
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="break-words text-sm font-semibold">
                        {e.name} {e.soldOn && <Badge>Sold</Badge>}
                      </p>
                      <p className="text-xs text-[#6b705c]">
                        {formatDateOnly(e.purchasedOn)} · {money(e.cost)} over {plural(e.lifeYears, "year")} ·{" "}
                        {money(depreciationInYear(e, year, asOf))} wear in {year}
                      </p>
                    </div>
                    <span className="shrink-0 text-sm font-bold tabular-nums">{money(bookValue(e, asOf))}</span>
                  </summary>
                  <div className="mt-3 flex flex-wrap items-end gap-3 border-t border-[#f0ece2] pt-3">
                    {e.soldOn ? (
                      <p className="text-sm">
                        Sold {formatDateOnly(e.soldOn)} for {money(e.soldFor ?? 0)}
                      </p>
                    ) : (
                      <form action={markEquipmentSold.bind(null, e.id)} className="flex flex-wrap items-end gap-3">
                        <label className={label}>
                          Sold on
                          <input name="sold_on" type="date" min={e.purchasedOn} max={today} defaultValue={today} required className={input} />
                        </label>
                        <label className={label}>
                          Sold for
                          <input name="sold_for" type="number" step="0.01" min="0" required className={`${input} block !w-32`} />
                        </label>
                        <button className={buttonClass("secondary", "sm")}>Mark sold</button>
                      </form>
                    )}
                    <form action={removeEquipment.bind(null, e.id)}>
                      <ConfirmSubmitButton
                        confirmMessage={`Take ${e.name} off the equipment list?`}
                        className={buttonClass("ghost", "sm")}
                      >
                        Remove
                      </ConfirmSubmitButton>
                    </form>
                  </div>
                </details>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card title="Add equipment">
        <form action={addEquipment} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className={`${label} sm:col-span-2`}>
            What is it
            <input name="name" required placeholder="Truck, trailer, power broom" className={input} />
          </label>
          <label className={label}>
            Bought on
            <input name="purchased_on" type="date" max={today} required className={input} />
          </label>
          <label className={label}>
            Cost
            <input name="cost" type="number" step="0.01" min="0.01" required className={input} />
          </label>
          <label className={label}>
            Years it lasts
            <input name="life_years" type="number" min="1" max="40" defaultValue={5} required className={input} />
          </label>
          <label className={`${label} sm:col-span-2`}>
            Notes
            <input name="notes" className={input} />
          </label>
          <label className="flex items-center gap-2 self-end pb-2 text-sm">
            <input type="checkbox" name="in_expenses" /> Already in Expenses
          </label>
          <button className={`${buttonClass("primary")} sm:col-span-2 lg:col-span-4 lg:justify-self-start`}>Add</button>
        </form>
      </Card>
    </>
  );
}
