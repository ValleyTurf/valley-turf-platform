export const dynamic = "force-dynamic";
export const revalidate = 0;

// Everything a job's cost is worked out from: what materials, hours and
// equipment are worth. One line each that opens to edit (redone 2027-01-02 to
// his mockup): an old pay rate is under the person it was for, and retired
// equipment is in its own list.
import { getAccess } from "@/lib/access";
import type { ReactNode } from "react";
import { Chevron } from "@/app/components/Cards";
import ConfirmSubmitButton from "@/app/components/ConfirmSubmitButton";
import Link from "@/app/components/Link";
import { PageShell, buttonClass } from "@/app/components/ui";
import { formatCurrencyPrecise as money, formatDateOnly as date, formatNumber, toNumber } from "@/lib/format";
import { phoenixToday } from "@/lib/phoenixDate";
import { currentRate, groupRates, type PayRate } from "@/lib/payRateList";
import { supabaseServer } from "@/lib/supabase-server";
import { deleteOverheadCost, updateOverheadCost } from "../costs/actions";
import AddCost from "./AddCost";
import { deleteEmployee, deleteEquipment, deleteMaterial, updateEmployee, updateEquipment, updateMaterial } from "./actions";
import { OVERHEAD_CATEGORY_OPTIONS } from "./constants";

type Material = {
  id: string;
  name: string;
  unit_label: string;
  unit_cost: number | string;
  notes: string | null;
  start_date: string | null;
  end_date: string | null;
};
type Equipment = {
  equipment_id: string;
  name: string;
  total_cost: number | string;
  in_service_date: string;
  retired_date: string | null;
  uses_logged: number | string;
  next_use_cost: number | string;
};
type OverheadCost = {
  id: string;
  name: string;
  category: string | null;
  cost_type: string;
  amount: number | string;
  start_date: string;
  end_date: string | null;
  notes: string | null;
};

const BOX = "min-w-0 overflow-hidden rounded-2xl border border-[#ece8dc] bg-white shadow-sm";
const LINE = "grid items-center gap-x-3 px-4 py-2.5 text-sm tabular-nums";
const THREE = `${LINE} grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)_84px_16px]`;
const EQUIPMENT = `${LINE} grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_minmax(0,1fr)_16px] lg:gap-x-7 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,.7fr)_minmax(0,1fr)_minmax(0,.6fr)_minmax(0,1fr)_minmax(0,1fr)_16px]`;
const WIDE = "hidden lg:block";
const INPUT =
  "mt-1 w-full rounded-lg border border-[#d9d4c6] bg-white px-3 py-2 text-sm text-[#174734] outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20";

export default async function MaterialsPage() {
  const pay = (await getAccess()).can("show_pay");
  const today = phoenixToday();
  const [materialsResult, ratesResult, equipmentResult, costsResult] = await Promise.all([
    supabaseServer
      .from("materials")
      .select("id, name, unit_label, unit_cost, notes, start_date, end_date")
      .neq("unit_label", "hour")
      .order("name", { ascending: true }),
    supabaseServer.from("materials").select("id, name, unit_cost, start_date, end_date").eq("unit_label", "hour").order("name", { ascending: true }),
    supabaseServer
      .from("equipment_usage_summary")
      .select("equipment_id, name, total_cost, in_service_date, retired_date, uses_logged, next_use_cost")
      .order("name", { ascending: true }),
    supabaseServer
      .from("overhead_costs")
      .select("id, name, category, cost_type, amount, start_date, end_date, notes")
      .order("cost_type", { ascending: true })
      .order("name", { ascending: true }),
  ]);

  const materials = (materialsResult.data ?? []) as Material[];
  const people = groupRates((ratesResult.data ?? []) as PayRate[], today);
  const equipment = (equipmentResult.data ?? []) as Equipment[];
  const costs = (costsResult.data ?? []) as OverheadCost[];
  const isRetired = (item: Equipment) => item.retired_date !== null && item.retired_date <= today;
  const isOld = (material: Material) => material.end_date !== null && material.end_date < today;
  const oldMaterials = materials.filter(isOld).sort((a, b) => a.name.localeCompare(b.name) || b.end_date!.localeCompare(a.end_date!));
  const inUse = equipment.filter((item) => !isRetired(item));
  const retired = equipment.filter(isRetired);

  const problems = [
    materialsResult.error && "materials",
    ratesResult.error && "pay rates",
    equipmentResult.error && "equipment",
    costsResult.error && "overhead costs",
  ].filter(Boolean);

  return (
    <PageShell>
      <AddCost />

      {problems.length > 0 && (
        <p className="rounded-2xl border border-red-200 bg-white p-4 text-sm font-bold text-red-700">Couldn&apos;t load {problems.join(", ")}</p>
      )}

      <div className="space-y-3">
        <div className="grid items-start gap-3 lg:grid-cols-2">
          <section className={BOX}>
            <Heading>Materials</Heading>
            {materials.every(isOld) && <Nothing>No materials yet.</Nothing>}
            {materials
              .filter((material) => !isOld(material))
              .map((material) => (
                <MaterialLine key={material.id} material={material} today={today} />
              ))}
          </section>

          {pay && <section className={BOX}>
            <Heading>Pay Rates</Heading>
            {people.length === 0 && <Nothing>No pay rates yet.</Nothing>}
            {people.map((person) => (
              <PersonLine key={person.name} person={person} today={today} />
            ))}
          </section>}
        </div>

        <section className={BOX}>
          <Heading>Equipment</Heading>
          <EquipmentHeadings last="Charged per Use" />
          {inUse.length === 0 && <Nothing>No equipment yet.</Nothing>}
          {inUse.map((item) => (
            <EquipmentLine key={item.equipment_id} item={item} retired={false} />
          ))}
        </section>

        {retired.length > 0 && (
          <Closed title="Retired Equipment" count={retired.length}>
            <EquipmentHeadings last="Retired" />
            {retired.map((item) => (
              <EquipmentLine key={item.equipment_id} item={item} retired />
            ))}
          </Closed>
        )}

        {/* A new price ends one and starts the next. What was logged at the old
            price keeps it. */}
        {oldMaterials.length > 0 && (
          <Closed title="Old Materials" count={oldMaterials.length}>
            {oldMaterials.map((material) => (
              <MaterialLine key={material.id} material={material} today={today} />
            ))}
          </Closed>
        )}

        {/* Overhead comes from Expenses now. These only matter to the months
            they covered. */}
        {costs.length > 0 && (
          <Closed title="Old Overhead Costs" count={costs.length}>
            {costs.map((cost) => (
              <OverheadLine key={cost.id} cost={cost} />
            ))}
          </Closed>
        )}
      </div>
    </PageShell>
  );
}

const Heading = ({ children }: { children: ReactNode }) => <h2 className="px-4 py-3 text-[17px] font-bold">{children}</h2>;
const Nothing = ({ children }: { children: ReactNode }) => <p className="border-t border-[#eee9dc] px-4 py-4 text-sm text-[#6b705c]">{children}</p>;

function Closed({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  return (
    <details className={`group/fold ${BOX}`}>
      <summary className="flex cursor-pointer list-none items-center gap-2.5 px-4 py-3 hover:bg-[#fbfaf6] [&::-webkit-details-marker]:hidden">
        <h2 className="text-base font-bold">{title}</h2>
        <span className="text-[13px] text-[#6b705c]">{count}</span>
        <Chevron className="ml-auto group-open/fold:rotate-180" />
      </summary>
      {children}
    </details>
  );
}

// A line that opens to what's behind it.
function Opens({ columns, line, children }: { columns: string; line: ReactNode; children: ReactNode }) {
  return (
    <details className="group/line border-t border-[#eee9dc]">
      <summary className={`${columns} cursor-pointer list-none hover:bg-[#fbfaf6] [&::-webkit-details-marker]:hidden`}>
        {line}
        <Chevron className="group-open/line:rotate-180" />
      </summary>
      <div className="border-t border-[#eee9dc] bg-[#f7f6f1] px-4 py-3">{children}</div>
    </details>
  );
}

const Fields = ({ children }: { children: ReactNode }) => (
  <div className="grid gap-3 [grid-template-columns:repeat(auto-fit,minmax(150px,1fr))]">{children}</div>
);

// Fuel is $0.1885 a mile, not $0.19.
const exact = (cost: number | string) => {
  const places = String(toNumber(cost)).split(".")[1]?.length ?? 0;
  return places > 2 ? `$${toNumber(cost).toFixed(Math.min(places, 4))}` : money(cost);
};

function Field({
  label,
  name,
  value,
  type = "text",
  step = "0.01",
  required,
}: {
  label: string;
  name: string;
  value: string | number;
  type?: "text" | "date" | "number";
  step?: string;
  required?: boolean;
}) {
  return (
    <label className="text-xs font-bold text-[#9c7a20]">
      {label}
      <input
        name={name}
        type={type}
        defaultValue={value}
        required={required}
        {...(type === "number" ? { step, min: "0" } : {})}
        className={`${INPUT} font-normal`}
      />
    </label>
  );
}

function Choice({ label, name, value, options }: { label: string; name: string; value: string; options: { value: string; label: string }[] }) {
  return (
    <label className="text-xs font-bold text-[#9c7a20]">
      {label}
      <select name={name} defaultValue={value} className={`${INPUT} font-normal`}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

type Action = (formData: FormData) => Promise<void>;

function EditForm({
  save,
  remove,
  removeLabel,
  confirm,
  children,
}: {
  save: Action;
  remove: Action;
  removeLabel: string;
  confirm: string;
  children: ReactNode;
}) {
  return (
    <form action={save} className="space-y-3">
      <Fields>{children}</Fields>
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={buttonClass("primary", "sm")}>
          Save Changes
        </button>
        <ConfirmSubmitButton
          formAction={remove}
          confirmMessage={confirm}
          className="rounded-xl border border-red-300 bg-white px-3 py-1.5 text-sm font-semibold text-red-700 transition hover:bg-red-50"
        >
          {removeLabel}
        </ConfirmSubmitButton>
      </div>
    </form>
  );
}

function MaterialLine({ material, today }: { material: Material; today: string }) {
  const { start_date: from, end_date: to } = material;
  const period =
    to && to < today ? `, ${from ? `${date(from)} to` : "until"} ${date(to)}` : from ? `, ${from > today ? "starts" : "since"} ${date(from)}` : "";
  return (
    <Opens
      columns={THREE}
      line={
        <>
          <b className="truncate">{material.name}</b>
          <span className="text-[13px] text-[#6b705c]">
            per {material.unit_label}
            {period}
          </span>
          <b className="text-right">{exact(material.unit_cost)}</b>
        </>
      }
    >
      <EditForm
        save={updateMaterial.bind(null, material.id)}
        remove={deleteMaterial.bind(null, material.id)}
        removeLabel="Delete Material"
        confirm={`Delete ${material.name}? This can't be undone.`}
      >
        <Field label="Name" name="name" value={material.name} required />
        <Field label="Unit" name="unit_label" value={material.unit_label} required />
        <Field label="Cost per Unit ($)" name="unit_cost" type="number" step="any" value={toNumber(material.unit_cost)} required />
        <Field label="Start Date" name="start_date" type="date" value={material.start_date ?? ""} />
        <Field label="End Date" name="end_date" type="date" value={material.end_date ?? ""} />
        <Field label="Notes" name="notes" value={material.notes ?? ""} />
      </EditForm>
    </Opens>
  );
}

function RateForm({ name, rate }: { name: string; rate: PayRate }) {
  return (
    <EditForm
      save={updateEmployee.bind(null, rate.id)}
      remove={deleteEmployee.bind(null, rate.id)}
      removeLabel="Remove This Rate"
      confirm={`Remove ${name}'s ${money(rate.unit_cost)} rate? This can't be undone.`}
    >
      <Field label="Name" name="employee_name" value={name} required />
      <Field label="Hourly Rate ($)" name="hourly_rate" type="number" value={toNumber(rate.unit_cost)} required />
      <Field label="Start Date" name="start_date" type="date" value={rate.start_date ?? ""} />
      <Field label="End Date" name="end_date" type="date" value={rate.end_date ?? ""} />
    </EditForm>
  );
}

const ratePeriod = (rate: PayRate, today: string): string => {
  const { start_date: from, end_date: to } = rate;
  if (from && from > today) return `starts ${date(from)}`;
  if (from) return to ? `${date(from)} to ${date(to)}` : `since ${date(from)}`;
  return to ? `until ${date(to)}` : "always";
};

// Every rate someone has had. Pay is set on Team, which adds the dated rate
// here; editing one here is for a helper with no login, or fixing history.
function PersonLine({ person, today }: { person: { name: string; rates: PayRate[] }; today: string }) {
  const now = currentRate(person.rates, today);
  const shown = now ?? person.rates[0];
  return (
    <Opens
      columns={THREE}
      line={
        <>
          <b className="truncate">{person.name}</b>
          <span className="text-[13px] text-[#6b705c]">
            {now
              ? now.start_date
                ? `since ${date(now.start_date)}`
                : ""
              : shown.end_date && shown.end_date < today
                ? `ended ${date(shown.end_date)}`
                : ratePeriod(shown, today)}
          </span>
          <b className="text-right">{money(shown.unit_cost)}/hr</b>
        </>
      }
    >
      <Link href="/team" className={buttonClass("primary", "sm")}>
        Change Pay on Team
      </Link>
      <div className="mt-2">
        {person.rates.map((rate) => (
          <details key={rate.id} className="group/rate border-t border-[#e9e4d6] first:border-0">
            <summary className="flex cursor-pointer list-none items-center gap-3 py-2 text-[13.5px] [&::-webkit-details-marker]:hidden">
              <span>
                {ratePeriod(rate, today)}
                {rate.id === now?.id && <span className="text-[#6b705c]"> (now)</span>}
              </span>
              <b className="ml-auto">{money(rate.unit_cost)}/hr</b>
              <span className={`${buttonClass("secondary", "sm")} group-open/rate:hidden`}>Edit</span>
            </summary>
            <div className="pb-3 pt-1">
              <RateForm name={person.name} rate={rate} />
            </div>
          </details>
        ))}
      </div>
    </Opens>
  );
}

function EquipmentHeadings({ last }: { last: string }) {
  return (
    <div className={`${EQUIPMENT} border-t border-[#eee9dc] bg-[#f7f6f1] !py-2 !text-[11px] font-bold uppercase tracking-[0.06em] text-[#6b705c]`}>
      <span>Name</span>
      <span className={`${WIDE} text-right`}>Bought For</span>
      <span className={WIDE}>In Service</span>
      <span className={`${WIDE} text-right`}>Uses</span>
      <span className="text-right">Cost per Use</span>
      <span className="text-right">{last}</span>
      <span />
    </div>
  );
}

// Cost per use is what it has really cost so far: the price over the uses
// logged. What a job is charged is a flat $1, whatever that comes to (his
// call), so the two sit side by side.
function EquipmentLine({ item, retired }: { item: Equipment; retired: boolean }) {
  const uses = toNumber(item.uses_logged);
  return (
    <Opens
      columns={EQUIPMENT}
      line={
        <>
          <b className="min-w-0 lg:truncate">{item.name}</b>
          <span className={`${WIDE} text-right`}>{money(item.total_cost)}</span>
          <span className={WIDE}>{date(item.in_service_date)}</span>
          <span className={`${WIDE} text-right`}>{formatNumber(uses)}</span>
          <b className="text-right text-[#9c7a20]">{uses > 0 ? money(toNumber(item.total_cost) / uses) : "-"}</b>
          <span className="text-right">{retired ? date(item.retired_date) : money(item.next_use_cost)}</span>
        </>
      }
    >
      <p className="mb-3 text-[13px] text-[#6b705c] lg:hidden">
        {money(item.total_cost)}, in service {date(item.in_service_date)}, {formatNumber(uses)} {uses === 1 ? "use" : "uses"}
      </p>
      <EditForm
        save={updateEquipment.bind(null, item.equipment_id)}
        remove={deleteEquipment.bind(null, item.equipment_id)}
        removeLabel="Delete Equipment"
        confirm={`Delete ${item.name}? This can't be undone.`}
      >
        <Field label="Name" name="name" value={item.name} required />
        <Field label="Purchase Price ($)" name="total_cost" type="number" value={toNumber(item.total_cost)} required />
        <Field label="In Service Date" name="in_service_date" type="date" value={item.in_service_date} required />
        <Field label="Retirement Date" name="retired_date" type="date" value={item.retired_date ?? ""} />
      </EditForm>
    </Opens>
  );
}

function monthsCovered(cost: OverheadCost): number | null {
  if (cost.cost_type !== "amortized" || !cost.end_date) return null;
  const [from, to] = [cost.start_date, cost.end_date].map((day) => Number(day.slice(0, 4)) * 12 + Number(day.slice(5, 7)));
  return Math.max(1, to - from + 1);
}

function OverheadLine({ cost }: { cost: OverheadCost }) {
  const months = monthsCovered(cost);
  return (
    <Opens
      columns={THREE}
      line={
        <>
          <b className="truncate">{cost.name}</b>
          <span className="text-[13px] text-[#6b705c]">
            {cost.category || "Uncategorized"}, {date(cost.start_date)} {cost.end_date ? `to ${date(cost.end_date)}` : "on"}
          </span>
          <span className="text-right">
            <b>{money(cost.amount)}</b>
            {months && <span className="block text-xs text-[#6b705c]">{money(toNumber(cost.amount) / months)}/mo</span>}
          </span>
        </>
      }
    >
      <EditForm
        save={updateOverheadCost.bind(null, cost.id)}
        remove={deleteOverheadCost.bind(null, cost.id)}
        removeLabel="Delete Cost"
        confirm={`Delete ${cost.name}? This can't be undone.`}
      >
        <Field label="Name" name="name" value={cost.name} required />
        <Choice
          label="Category"
          name="category"
          value={cost.category ?? "Other"}
          options={OVERHEAD_CATEGORY_OPTIONS.map((option) => ({ value: option, label: option }))}
        />
        <Choice
          label="Type"
          name="cost_type"
          value={cost.cost_type}
          options={[
            { value: "recurring", label: "Recurring monthly" },
            { value: "amortized", label: "Amortized over a date range" },
          ]}
        />
        <Field label="Amount ($)" name="amount" type="number" value={toNumber(cost.amount)} required />
        <Field label="Start Date" name="start_date" type="date" value={cost.start_date} required />
        <Field label="End Date" name="end_date" type="date" value={cost.end_date ?? ""} />
        <Field label="Notes" name="notes" value={cost.notes ?? ""} />
      </EditForm>
    </Opens>
  );
}
