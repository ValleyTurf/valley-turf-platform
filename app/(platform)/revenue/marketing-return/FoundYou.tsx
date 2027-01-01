// How Customers Found You, on Marketing Analytics (Ryan, 2027-01-01): every
// customer so far by how they heard about us, who refers the most, and the
// choices offered for "How did you hear about us?". It used to be Referral
// Sources under Reports and again under Settings. Counts include choices
// that have been turned off, so nothing already recorded disappears.
import { Fold } from "@/app/components/Cards";
import Link from "@/app/components/Link";
import { fetchAllCustomers } from "@/lib/allCustomers";
import { getCurrentUser } from "@/lib/currentUser";
import { listAllReferralSources } from "@/lib/referralSource";
import EditChoices from "./EditChoices";
import SourceList, { type Source, type SourceCustomer } from "./SourceList";

type CustomerRow = {
  jobber_client_id: string;
  full_name: string | null;
  first_name: string | null;
  last_name: string | null;
  company_name: string | null;
  referral_source: string | null;
  referred_by_customer_id: string | null;
};

const nameOf = (row: CustomerRow) =>
  row.full_name || [row.first_name, row.last_name].filter(Boolean).join(" ") || row.company_name || "Unnamed Customer";
const HEADING = "text-xs font-bold uppercase tracking-[0.08em] text-[#9c7a20]";

export default async function FoundYou() {
  const [{ data: customers, error }, choices, user] = await Promise.all([
    fetchAllCustomers<CustomerRow>("jobber_client_id, full_name, first_name, last_name, company_name, referral_source, referred_by_customer_id"),
    listAllReferralSources(),
    getCurrentUser(),
  ]);
  const byId = new Map(customers.map((customer) => [customer.jobber_client_id, customer]));

  const from = (source: string | null): SourceCustomer[] =>
    customers
      .filter((customer) => (customer.referral_source || null) === source)
      .map((customer) => {
        const referrer = customer.referred_by_customer_id ? byId.get(customer.referred_by_customer_id) : undefined;
        return { id: customer.jobber_client_id, name: nameOf(customer), referredBy: source === "referral" && referrer ? nameOf(referrer) : null };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  const sources: Source[] = [
    ...choices
      .map((choice) => ({ value: choice.value, label: choice.label, customers: from(choice.value) }))
      .sort((a, b) => b.customers.length - a.customers.length),
    { value: "not-set", label: "No source (mostly older customers)", customers: from(null) },
  ];

  const referred = new Map<string, CustomerRow[]>();
  for (const customer of customers) {
    if (customer.referral_source !== "referral" || !customer.referred_by_customer_id) continue;
    referred.set(customer.referred_by_customer_id, [...(referred.get(customer.referred_by_customer_id) ?? []), customer]);
  }
  const referrers = Array.from(referred).sort((a, b) => b[1].length - a[1].length);

  return (
    <Fold open title="How Customers Found You" status={<span className="text-[#6b705c]">Everyone so far</span>}>
      {error && <p className="mt-3 text-sm font-bold text-red-700">Couldn&apos;t load customers: {error.message}</p>}
      <div className="mt-3 grid items-start gap-x-8 gap-y-5 lg:grid-cols-[2fr_1fr]">
        <div>
          <div className="flex items-center justify-between gap-3">
            <h3 className={HEADING}>By source</h3>
            {user && user.role !== "staff" && <EditChoices choices={choices} />}
          </div>
          <SourceList sources={sources} />
        </div>
        <div>
          <h3 className={HEADING}>Top referrers</h3>
          {referrers.length === 0 && <p className="mt-3 text-sm text-[#6b705c]">None yet. Set Referred By on a customer whose source is Referral.</p>}
          <div className="mt-1 divide-y divide-[#eee9dc]">
            {referrers.map(([id, friends]) => (
              <div key={id} className="py-2 text-sm">
                <p className="flex items-center justify-between gap-3 font-bold">
                  {byId.has(id) ? (
                    <Link href={`/customers/${encodeURIComponent(id)}`} className="hover:underline">
                      {nameOf(byId.get(id)!)}
                    </Link>
                  ) : (
                    "Former customer"
                  )}
                  <span className="text-[#9c7a20]">{friends.length}</span>
                </p>
                <p className="text-xs text-[#6b705c]">
                  {friends.map((friend, index) => (
                    <span key={friend.jobber_client_id}>
                      {index > 0 && ", "}
                      <Link href={`/customers/${encodeURIComponent(friend.jobber_client_id)}`} className="hover:underline">
                        {nameOf(friend)}
                      </Link>
                    </span>
                  ))}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Fold>
  );
}
