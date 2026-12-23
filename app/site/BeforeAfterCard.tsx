import Image from "next/image";
import type { SitePair } from "@/lib/beforeAfter";

// A real before and after from one yard, side by side.
export function BeforeAfterCard({ pair, className = "" }: { pair: SitePair; className?: string }) {
  const place = pair.city ? ` in ${pair.city}, AZ` : "";
  return (
    <div className={`grid grid-cols-2 gap-0.5 overflow-hidden ${className}`}>
      {(
        [
          ["Before", pair.beforeUrl, `Artificial turf${place} before cleaning`],
          ["After", pair.afterUrl, `Artificial turf${place} after cleaning by Valley Turf Revival`],
        ] as const
      ).map(([label, url, alt]) => (
        <div key={label} className="relative h-full min-h-full">
          <Image src={url} alt={alt} fill sizes="(min-width: 1024px) 25vw, 50vw" className="object-cover" />
          <span
            className={`absolute left-2 top-2 rounded-md px-2 py-0.5 text-xs font-bold text-white ${
              label === "Before" ? "bg-[#424b46]" : "bg-[#174734]"
            }`}
          >
            {label}
          </span>
        </div>
      ))}
    </div>
  );
}
