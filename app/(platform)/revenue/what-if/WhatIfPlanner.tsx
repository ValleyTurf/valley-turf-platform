"use client";

import { useMemo, useState } from "react";
import {
  hireTech,
  laborCostPerHour,
  newService,
  nonLaborCostPerVisit,
  secondTruck,
  type Baseline,
  type Result,
} from "@/lib/whatIfLogic";

type Tab = "hire" | "truck" | "service";

function money(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "-";
  const sign = value < 0 ? "-" : "";
  return `${sign}$${Math.abs(Math.round(value)).toLocaleString("en-US")}`;
}

function monthName(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
}

function NumberField({
  label,
  value,
  onChange,
  prefix,
  suffix,
  step = 1,
  hint,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  prefix?: string;
  suffix?: string;
  step?: number;
  hint?: string;
}) {
  return (
    <label className="block">
      <span className="text-xs font-bold text-[#9c7a20]">{label}</span>
      <div className="mt-1 flex items-center gap-1 rounded-lg border border-[#d9d4c6] bg-white px-3 py-2">
        {prefix && <span className="text-sm text-[#6b705c]">{prefix}</span>}
        <input
          type="number"
          inputMode="decimal"
          step={step}
          min={0}
          value={Number.isFinite(value) ? value : 0}
          onChange={(e) => onChange(Number(e.target.value))}
          className="w-full bg-transparent text-base outline-none"
        />
        {suffix && <span className="whitespace-nowrap text-sm text-[#6b705c]">{suffix}</span>}
      </div>
      {hint && <span className="mt-1 block text-[11px] text-[#6b705c]">{hint}</span>}
    </label>
  );
}

export default function WhatIfPlanner({ baseline: b }: { baseline: Baseline }) {
  const [tab, setTab] = useState<Tab>("hire");
  const hours = b.avgHoursPerVisit ?? 1.5;
  const impliedRate = laborCostPerHour(b);

  // Hire a tech
  const [wage, setWage] = useState(20);
  const [hoursPerWeek, setHoursPerWeek] = useState(30);
  const [taxPct, setTaxPct] = useState(10);
  const [hireVisits, setHireVisits] = useState(Math.max(1, Math.round((30 * 0.75) / hours)));

  // Second truck
  const [truckUpfront, setTruckUpfront] = useState(5000);
  const [truckPayment, setTruckPayment] = useState(650);
  const [truckInsurance, setTruckInsurance] = useState(200);
  const [truckMaintenance, setTruckMaintenance] = useState(75);
  const [truckVisits, setTruckVisits] = useState(15);
  const [truckLabor, setTruckLabor] = useState(true);

  // New service
  const [price, setPrice] = useState(150);
  const [materials, setMaterials] = useState(30);
  const [jobHours, setJobHours] = useState(1);
  const [rate, setRate] = useState(impliedRate ?? 25);
  const [jobs, setJobs] = useState(8);
  const [startup, setStartup] = useState(500);

  const result: Result = useMemo(() => {
    if (tab === "hire") {
      return hireTech(b, { hourlyWage: wage, hoursPerWeek, payrollTaxPct: taxPct, extraVisitsPerWeek: hireVisits });
    }
    if (tab === "truck") {
      return secondTruck(b, {
        upfrontCost: truckUpfront,
        monthlyPayment: truckPayment,
        insurancePerMonth: truckInsurance,
        maintenancePerMonth: truckMaintenance,
        extraVisitsPerWeek: truckVisits,
        includeLabor: truckLabor,
      });
    }
    return newService(b, {
      pricePerJob: price,
      materialsPerJob: materials,
      laborHoursPerJob: jobHours,
      laborCostPerHour: rate,
      jobsPerMonth: jobs,
      startupCost: startup,
    });
  }, [tab, b, wage, hoursPerWeek, taxPct, hireVisits, truckUpfront, truckPayment, truckInsurance, truckMaintenance, truckVisits, truckLabor, price, materials, jobHours, rate, jobs, startup]);

  const tabClass = (active: boolean) =>
    `rounded-xl px-4 py-2 text-sm font-bold transition ${
      active ? "bg-[#174734] text-white" : "border border-[#d8d3c6] bg-white text-[#6b705c] hover:border-[#d4af37]"
    }`;

  const cashAfter12 =
    b.cashInBank == null ? null : b.cashInBank - result.upfrontCash + result.monthlyProfitChange * 12;

  return (
    <div className="space-y-6">
      <section className="rounded-2xl bg-white p-5 shadow">
        <h2 className="text-lg font-bold">Your numbers today</h2>
        <p className="mt-1 text-xs text-[#6b705c]">
          Monthly averages for {b.months.map(monthName).join(", ")}.
          {b.invoicesMissingCosts
            ? ` ${b.invoicesMissingCosts} invoice${b.invoicesMissingCosts === 1 ? " is" : "s are"} missing job costs, so cost per visit may read a little low.`
            : ""}
        </p>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
          <div><dt className="text-[#6b705c]">Revenue / month</dt><dd className="font-bold">{money(b.monthlyRevenue)}</dd></div>
          <div><dt className="text-[#6b705c]">Net profit / month</dt><dd className="font-bold">{money(b.monthlyNetProfit)}</dd></div>
          <div><dt className="text-[#6b705c]">Visits / month</dt><dd className="font-bold">{Math.round(b.monthlyVisits)}</dd></div>
          <div><dt className="text-[#6b705c]">Revenue / visit</dt><dd className="font-bold">{money(b.revenuePerVisit)}</dd></div>
          <div><dt className="text-[#6b705c]">Labor / visit</dt><dd className="font-bold">{money(b.laborPerVisit)}</dd></div>
          <div><dt className="text-[#6b705c]">Fuel, materials, equipment, card fees / visit</dt><dd className="font-bold">{money(nonLaborCostPerVisit(b))}</dd></div>
          <div><dt className="text-[#6b705c]">Crew hours / visit</dt><dd className="font-bold">{b.avgHoursPerVisit ?? "-"}</dd></div>
          <div><dt className="text-[#6b705c]">Cash in bank</dt><dd className="font-bold">{money(b.cashInBank)}</dd></div>
        </dl>
      </section>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={tabClass(tab === "hire")} onClick={() => setTab("hire")}>Hire a tech</button>
        <button type="button" className={tabClass(tab === "truck")} onClick={() => setTab("truck")}>Second truck</button>
        <button type="button" className={tabClass(tab === "service")} onClick={() => setTab("service")}>Add a service</button>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <section className="rounded-2xl bg-white p-5 shadow">
          {tab === "hire" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField label="Hourly wage" value={wage} onChange={setWage} prefix="$" step={0.5} />
              <NumberField label="Hours per week" value={hoursPerWeek} onChange={setHoursPerWeek} />
              <NumberField
                label="Employer taxes and workers' comp"
                value={taxPct}
                onChange={setTaxPct}
                suffix="% of wages"
                hint="Roughly 8-12% is common; your accountant or Gusto can confirm."
              />
              <NumberField
                label="Extra visits per week they'd add"
                value={hireVisits}
                onChange={setHireVisits}
                hint={b.avgHoursPerVisit ? `Your visits average ${b.avgHoursPerVisit} crew hours.` : undefined}
              />
            </div>
          )}
          {tab === "truck" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField label="Down payment or cash price" value={truckUpfront} onChange={setTruckUpfront} prefix="$" step={100} />
              <NumberField label="Monthly payment" value={truckPayment} onChange={setTruckPayment} prefix="$" step={10} />
              <NumberField label="Insurance per month" value={truckInsurance} onChange={setTruckInsurance} prefix="$" step={10} />
              <NumberField label="Maintenance per month" value={truckMaintenance} onChange={setTruckMaintenance} prefix="$" step={5} />
              <NumberField label="Extra visits per week" value={truckVisits} onChange={setTruckVisits} />
              <label className="flex items-center gap-2 self-end pb-2 text-sm">
                <input type="checkbox" checked={truckLabor} onChange={(e) => setTruckLabor(e.target.checked)} />
                Count crew time at today&apos;s labor cost per visit
              </label>
            </div>
          )}
          {tab === "service" && (
            <div className="grid gap-4 sm:grid-cols-2">
              <NumberField label="Price per job" value={price} onChange={setPrice} prefix="$" step={5} />
              <NumberField label="Materials per job" value={materials} onChange={setMaterials} prefix="$" step={1} />
              <NumberField label="Crew hours per job" value={jobHours} onChange={setJobHours} step={0.25} />
              <NumberField
                label="Labor cost per crew hour"
                value={rate}
                onChange={setRate}
                prefix="$"
                step={0.5}
                hint={impliedRate ? `Your job costing works out to about $${impliedRate}/hour.` : undefined}
              />
              <NumberField label="Jobs per month" value={jobs} onChange={setJobs} />
              <NumberField label="Startup cost (equipment, training)" value={startup} onChange={setStartup} prefix="$" step={50} />
            </div>
          )}
        </section>

        <section className="space-y-3 rounded-2xl bg-white p-5 shadow">
          <h2 className="text-lg font-bold">What it does</h2>
          <div className={`rounded-xl p-4 ${result.monthlyProfitChange >= 0 ? "bg-[#eef4ee]" : "bg-red-50"}`}>
            <p className="text-xs font-bold uppercase text-[#6b705c]">Monthly profit change</p>
            <p className={`text-3xl font-bold ${result.monthlyProfitChange >= 0 ? "" : "text-red-700"}`}>
              {result.monthlyProfitChange >= 0 ? "+" : ""}
              {money(result.monthlyProfitChange)}
            </p>
            <p className="mt-1 text-sm">
              Net profit {money(b.monthlyNetProfit)} to <strong>{money(result.newMonthlyProfit)}</strong> a month
            </p>
          </div>
          <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1.5 text-sm">
            <dt>Added revenue / month</dt><dd className="text-right font-semibold">{money(result.addedRevenue)}</dd>
            <dt>Added costs / month</dt><dd className="text-right font-semibold">{money(result.addedCosts)}</dd>
            {result.breakEvenVisitsPerWeek != null && (
              <>
                <dt>Break-even</dt>
                <dd className="text-right font-semibold">{result.breakEvenVisitsPerWeek} visits/week</dd>
              </>
            )}
            {result.upfrontCash > 0 && (
              <>
                <dt>Cash up front</dt><dd className="text-right font-semibold">{money(result.upfrontCash)}</dd>
                <dt>Pays back in</dt>
                <dd className="text-right font-semibold">
                  {result.paybackMonths == null ? "Never at these numbers" : `${result.paybackMonths} month${result.paybackMonths === 1 ? "" : "s"}`}
                </dd>
              </>
            )}
            {cashAfter12 != null && (
              <>
                <dt>Cash in 12 months vs today</dt>
                <dd className="text-right font-semibold">
                  {money(cashAfter12 - (b.cashInBank ?? 0))}
                </dd>
              </>
            )}
          </dl>
          {result.notes.map((note) => (
            <p key={note} className="rounded-lg bg-[#faf4e3] px-3 py-2 text-xs font-semibold text-[#9c7a20]">{note}</p>
          ))}
          <p className="text-[11px] text-[#6b705c]">
            Estimates from your averages. They don&apos;t include taxes on profit, seasonal swings, or time to ramp up.
          </p>
        </section>
      </div>
    </div>
  );
}
