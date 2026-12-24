"use client";

import Image from "next/image";
import Link from "@/app/components/Link";
import { useState, useTransition } from "react";
import { buttonClass } from "@/app/components/ui";
import type { BeforeAfterPair } from "@/lib/beforeAfter";
import { deletePairAction } from "./actions";

export default function PairList({ pairs }: { pairs: BeforeAfterPair[] }) {
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const remove = (id: string) =>
    startTransition(async () => {
      try {
        setError((await deletePairAction(id)).error);
      } catch {
        setError("Couldn't save. Check your connection and try again.");
      }
    });

  return (
    <div className="p-5">
      {error && <p className="mb-3 text-sm font-semibold text-red-700">{error}</p>}
      <div className="grid gap-4 md:grid-cols-2">
        {pairs.map((pair) => (
          <div key={pair.id} className="overflow-hidden rounded-xl border border-[#e7e2d5] bg-white">
            <div className="grid grid-cols-2 gap-0.5">
              {(
                [
                  ["Before", pair.beforeUrl],
                  ["After", pair.afterUrl],
                ] as const
              ).map(([label, url]) => (
                <div key={label} className="relative aspect-square bg-[#f5f4ef]">
                  <Image src={url} alt={`${label} photo for ${pair.customerName}`} fill sizes="256px" className="object-cover" />
                  <span className="absolute left-2 top-2 rounded-md bg-[#174734] px-2 py-0.5 text-xs font-bold text-white">
                    {label}
                  </span>
                </div>
              ))}
            </div>
            <div className="flex items-center justify-between gap-3 p-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold">{pair.customerName}</p>
                <p className="truncate text-xs text-[#6b705c]">{pair.city}</p>
              </div>
              <div className="flex shrink-0 flex-wrap justify-end gap-2">
                <Link href={`/gallery/post?pair=${pair.id}`} className={buttonClass("primary", "sm")}>
                  Make a post
                </Link>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => remove(pair.id)}
                  className={buttonClass("secondary", "sm")}
                >
                  Take off website
                </button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
