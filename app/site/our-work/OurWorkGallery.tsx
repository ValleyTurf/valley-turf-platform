"use client";

import Image from "next/image";
import { useRef, useState, useSyncExternalStore } from "react";
import type { SitePair } from "@/lib/beforeAfter";
import { BeforeAfterCard } from "../BeforeAfterCard";

export type WorkPhoto = { url: string; city: string | null };

const FIRST = 24;
const MORE = 24;

const slugOf = (city: string) => city.toLowerCase().replace(/[^a-z0-9]+/g, "-");
const altFor = (city: string | null) =>
  `Artificial turf cleaned by Valley Turf Revival${city ? ` in ${city}, AZ` : ""}`;

// The city lives in the address (#phoenix), so a city page can link
// straight to its photos and the back button works.
function subscribe(onChange: () => void) {
  window.addEventListener("hashchange", onChange);
  return () => window.removeEventListener("hashchange", onChange);
}

export default function OurWorkGallery({ pairs, photos }: { pairs: SitePair[]; photos: WorkPhoto[] }) {
  const hash = useSyncExternalStore(
    subscribe,
    () => window.location.hash.slice(1),
    () => ""
  );

  const counts = new Map<string, number>();
  for (const item of [...pairs, ...photos]) {
    if (item.city) counts.set(item.city, (counts.get(item.city) ?? 0) + 1);
  }
  const cities = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name]) => name);
  const city = cities.find((name) => slugOf(name) === hash) ?? null;

  const chip = (on: boolean) =>
    `rounded-full border px-4 py-1.5 text-sm font-semibold ${
      on ? "border-[#174734] bg-[#174734] text-white" : "border-[#d8ddd3] bg-white text-[#174734] hover:border-[#174734]"
    }`;

  if (pairs.length + photos.length === 0) {
    return <p className="mt-10 text-center text-[#6b705c]">New photos are on the way.</p>;
  }

  return (
    <>
      <nav aria-label="Photos by city" className="mt-8 flex flex-wrap justify-center gap-2">
        <a href="#all" className={chip(city === null)} aria-current={city === null ? "true" : undefined}>
          All
        </a>
        {cities.map((name) => (
          <a key={name} href={`#${slugOf(name)}`} className={chip(city === name)} aria-current={city === name ? "true" : undefined}>
            {name}
          </a>
        ))}
      </nav>
      <Results
        key={city ?? "all"}
        pairs={city ? pairs.filter((p) => p.city === city) : pairs}
        photos={city ? photos.filter((p) => p.city === city) : photos}
      />
    </>
  );
}

function Results({ pairs, photos }: { pairs: SitePair[]; photos: WorkPhoto[] }) {
  const [count, setCount] = useState(FIRST);
  const [open, setOpen] = useState<WorkPhoto | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  return (
    <>
      {pairs.length > 0 && (
        <div className="mt-10 flex flex-wrap justify-center gap-6">
          {pairs.map((pair) => (
            <figure key={pair.id} className="w-full sm:w-[calc(50%-0.75rem)]">
              <BeforeAfterCard pair={pair} className="aspect-[3/2] rounded-3xl shadow-sm" />
              {pair.city && <figcaption className="mt-2 text-sm font-semibold text-[#6b705c]">{pair.city}, AZ</figcaption>}
            </figure>
          ))}
        </div>
      )}

      {photos.length > 0 && (
        <div className="mt-10 flex flex-wrap justify-center gap-4">
          {photos.slice(0, count).map((photo) => (
            <button
              key={photo.url}
              type="button"
              onClick={() => {
                setOpen(photo);
                dialog.current?.showModal();
              }}
              aria-label={`See this photo larger${photo.city ? `, ${photo.city}` : ""}`}
              className="relative aspect-square w-[calc(50%-0.5rem)] overflow-hidden rounded-3xl shadow-sm sm:w-[calc(33.333%-0.7rem)] lg:w-[calc(25%-0.75rem)]"
            >
              <Image
                src={photo.url}
                alt={altFor(photo.city)}
                fill
                sizes="(min-width: 640px) 25vw, 50vw"
                className="object-cover"
              />
            </button>
          ))}
        </div>
      )}

      {photos.length > count && (
        <div className="mt-8 text-center">
          <button
            type="button"
            onClick={() => setCount((n) => n + MORE)}
            className="rounded-full border border-[#174734] bg-white px-7 py-3 text-base font-bold text-[#174734]"
          >
            Show more photos
          </button>
        </div>
      )}

      <dialog
        ref={dialog}
        onClose={() => setOpen(null)}
        onClick={(event) => {
          if (event.target === event.currentTarget) dialog.current?.close();
        }}
        className="m-auto w-[min(92vw,56rem)] overflow-hidden rounded-3xl bg-white p-0 backdrop:bg-black/70"
      >
        {open && (
          <>
            <div className="relative h-[75vh] bg-[#f5f4ef]">
              <Image src={open.url} alt={altFor(open.city)} fill sizes="92vw" className="object-contain" />
            </div>
            <div className="flex items-center justify-between gap-4 px-5 py-3">
              <p className="text-sm font-semibold text-[#6b705c]">{open.city ? `${open.city}, AZ` : ""}</p>
              <button
                type="button"
                onClick={() => dialog.current?.close()}
                className="rounded-full bg-[#174734] px-5 py-2 text-sm font-bold text-white"
              >
                Close
              </button>
            </div>
          </>
        )}
      </dialog>
    </>
  );
}
