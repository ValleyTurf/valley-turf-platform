"use client";

import { useEffect, useState } from "react";
import type { ReferralSourceOption } from "@/lib/referralSource";
import { getReferralSourceOptions } from "@/lib/referralSourceActions";

// Required "How did they hear about us?" for the quick ways to add someone
// new (Add Job pop-up, new quote). "Didn't say" is on the list for when
// nobody knows, so it never blocks the work.
export default function HowHeardSelect({ name, className }: { name: string; className: string }) {
  const [options, setOptions] = useState<ReferralSourceOption[] | null>(null);

  useEffect(() => {
    let active = true;
    getReferralSourceOptions()
      .then((list) => active && setOptions(list))
      .catch(() => active && setOptions([]));
    return () => {
      active = false;
    };
  }, []);

  return (
    <select
      name={name}
      // If the list can't load, don't trap them on the form.
      required={options === null || options.length > 0}
      defaultValue=""
      aria-label="How did they hear about us?"
      className={`${className} bg-white`}
    >
      <option value="" disabled>
        How did they hear about us?
      </option>
      {(options ?? []).map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}
