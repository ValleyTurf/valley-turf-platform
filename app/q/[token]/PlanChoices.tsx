// The plans on a quote, as plain form fields so the page needs no script.
// "How often" shows once full cleaning is picked.
import { formatCurrency } from "@/lib/format";
import { FULL_FREQUENCIES, type PlanPrices } from "@/lib/quotePlansLogic";

// Same work as What's Included on Quotes > Service Pricing.
const MONTHLY =
  "Includes a full cleaning every 3 months, same price every visit. On the visits in between, we blow off surface debris, deodorize and disinfect.";
const FULL = "A full cleaning every visit. You choose how often.";

const ROW =
  "group rounded-xl border border-[#e7e2d5] has-[input:checked]:border-[#174734] has-[input:checked]:bg-[#eef4ee]";

function Choice({
  value,
  title,
  about,
  price,
  checked,
}: {
  value: string;
  title: string;
  about?: string;
  price?: number;
  checked?: boolean;
}) {
  return (
    <label className="flex cursor-pointer gap-3 px-4 py-3">
      <input type="radio" name="plan" value={value} defaultChecked={checked} required className="mt-1 h-4 w-4 shrink-0 accent-[#174734]" />
      <span className="flex-1">
        <span className="font-semibold sm:flex sm:justify-between sm:gap-3">
          <span className="block">{title}</span>
          {price !== undefined && <span className="block font-bold">{formatCurrency(price)} a visit after that</span>}
        </span>
        {about && <span className="mt-1 block text-sm leading-5 text-[#6b705c]">{about}</span>}
      </span>
    </label>
  );
}

export default function PlanChoices({ prices, justThis }: { prices: PlanPrices; justThis: boolean }) {
  return (
    <div className="mt-3 space-y-2 text-left">
      {justThis && (
        <div className={ROW}>
          <Choice value="" title="Just the first visit" checked />
        </div>
      )}
      {prices.monthly !== null && (
        <div className={ROW}>
          <Choice value="monthly" title="Monthly maintenance" about={MONTHLY} price={prices.monthly} />
        </div>
      )}
      {prices.full !== null && (
        <div className={ROW}>
          <Choice value="full" title="Regular full cleaning" about={FULL} price={prices.full} />
          <label className="hidden items-center gap-3 px-4 pb-4 pl-11 text-sm font-semibold group-has-[input:checked]:flex">
            How often?
            <select
              name="often"
              defaultValue="quarterly"
              className="flex-1 rounded-lg border border-[#d9d4c6] bg-white px-3 py-2 text-base"
            >
              {FULL_FREQUENCIES.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label.charAt(0).toUpperCase() + f.label.slice(1)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </div>
  );
}
