export const dynamic = "force-dynamic";
export const revalidate = 0;

// Everyone, sorted by who is active (Ryan, 2027-01-02). It was 21 pages of
// names A to Z, and two out of three had never had a cleaning.
import Link from "@/app/components/Link";
import { PageHeader, PageShell, buttonClass } from "@/app/components/ui";
import { PlusIcon } from "@/app/components/icons";
import { loadCustomerList } from "@/lib/customerList";
import { PLANS, planService } from "@/lib/planNames";
import { classifyServiceLabel, fetchServiceColorRules } from "@/lib/scheduleServiceColors";
import { startEarly } from "@/lib/startEarly";
import CustomerLists from "./CustomerLists";

type Params = { search?: string; tag?: string; filter?: string };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<Params> }) {
  const list = startEarly(loadCustomerList());
  const [params, rules] = await Promise.all([searchParams, fetchServiceColorRules()]);
  const { customers, today } = await list;

  return (
    <PageShell>
      <PageHeader
        kicker="Customers"
        title="Customers"
        actions={
          <>
            <Link href="/customers/new" className={buttonClass("primary")}>
              <PlusIcon size={16} /> Add Customer
            </Link>
            <Link href="/customers/duplicates" className={buttonClass("secondary")}>
              Find Duplicates
            </Link>
          </>
        }
      />
      <CustomerLists
        key={`${params.search ?? ""}|${params.tag ?? ""}|${params.filter ?? ""}`}
        customers={customers}
        today={today}
        colors={Object.fromEntries(PLANS.map((plan) => [plan, classifyServiceLabel(planService(plan), rules).chip]))}
        startSearch={params.search ?? ""}
        startTag={params.tag ?? ""}
        openCanceled={params.filter === "canceled"}
      />
    </PageShell>
  );
}
