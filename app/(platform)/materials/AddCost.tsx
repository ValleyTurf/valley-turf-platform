"use client";

import { useState } from "react";
import { PlusIcon } from "@/app/components/icons";
import Link from "@/app/components/Link";
import { PageHeader, buttonClass } from "@/app/components/ui";
import AddCostInputForm from "./AddCostInputForm";

// The page's heading, with the add form opening right under it.
export default function AddCost() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <PageHeader
        kicker="Equipment"
        title="Materials & Costs"
        actions={
          <>
            <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className={buttonClass("primary")}>
              <PlusIcon size={16} /> Add a Cost
            </button>
            <Link href="/job-costs" className={buttonClass("secondary")}>
              Log Job Costs
            </Link>
          </>
        }
      />
      {open && (
        <section className="rounded-2xl border border-[#ece8dc] bg-white px-4 pb-4 shadow-sm sm:px-5 sm:pb-5">
          <AddCostInputForm />
        </section>
      )}
    </>
  );
}
