// The two plan prices, on the New Quote form and the quote page. Blank
// leaves that plan off the quote.
const FIELD =
  "mt-1 block w-40 rounded-lg border border-[#d9d4c6] px-3 py-2 text-sm font-normal text-[#174734] outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20";

export default function PlanPriceFields({
  monthly,
  full,
  monthlyHint,
}: {
  monthly: number | null;
  full: number | null;
  // The price list, for reference only.
  monthlyHint?: number | null;
}) {
  return (
    <>
      <label className="text-xs font-bold">
        Monthly maintenance, a visit
        <input
          name="plan_monthly_price"
          type="number"
          min="0"
          step="0.01"
          defaultValue={monthly ?? ""}
          placeholder={monthlyHint ? `List: ${monthlyHint}` : "Not offered"}
          className={FIELD}
        />
      </label>
      <label className="text-xs font-bold">
        Full cleaning, a visit
        <input
          name="plan_full_price"
          type="number"
          min="0"
          step="0.01"
          defaultValue={full ?? ""}
          placeholder="Not offered"
          className={FIELD}
        />
      </label>
    </>
  );
}
