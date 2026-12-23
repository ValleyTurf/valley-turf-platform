"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Card, buttonClass } from "@/app/components/ui";
import type { GalleryPhoto } from "@/lib/featuredGalleryPhotos";
import { createPairAction } from "../actions";
import { takenLabel } from "../takenLabel";

type Slot = "before" | "after";

export default function PairPicker({
  photos,
  clientId,
  startWith,
  back,
}: {
  photos: GalleryPhoto[];
  clientId: string;
  startWith: string | null;
  back: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [picked, setPicked] = useState<Record<Slot, string | null>>({ before: startWith, after: null });
  const [slot, setSlot] = useState<Slot>(startWith ? "after" : "before");
  const [error, setError] = useState<string | null>(null);

  const other: Record<Slot, Slot> = { before: "after", after: "before" };

  function pick(path: string) {
    setError(null);
    const next = { ...picked, [slot]: path };
    // The same photo can't be both.
    if (next[other[slot]] === path) next[other[slot]] = null;
    setPicked(next);
    if (!next[other[slot]]) setSlot(other[slot]);
  }

  function save() {
    const { before, after } = picked;
    if (!before || !after) return;
    startTransition(async () => {
      try {
        const result = await createPairAction(clientId, before, after);
        if (result.error) setError(result.error);
        else router.push(back);
      } catch {
        setError("Couldn't save. Check your connection and try again.");
      }
    });
  }

  // Newest visit first, photos from one day together.
  const days: { label: string; photos: GalleryPhoto[] }[] = [];
  for (const photo of photos) {
    const label = takenLabel(photo.takenAt) ?? "No date";
    const day = days.find((d) => d.label === label);
    if (day) day.photos.push(photo);
    else days.push({ label, photos: [photo] });
  }

  return (
    <>
      <Card className="sticky top-16 z-10">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <div className="grid flex-1 grid-cols-2 gap-3 sm:max-w-md">
            {(["before", "after"] as const).map((name) => {
              const photo = photos.find((p) => p.photoPath === picked[name]);
              return (
                <button
                  key={name}
                  type="button"
                  onClick={() => setSlot(name)}
                  aria-pressed={slot === name}
                  className={`relative aspect-[4/3] overflow-hidden rounded-xl border-2 bg-[#f5f4ef] text-sm font-semibold ${
                    slot === name ? "border-[#d4af37]" : "border-[#e7e2d5]"
                  }`}
                >
                  {photo ? (
                    <Image src={photo.photoUrl} alt={`Picked ${name} photo`} fill sizes="256px" className="object-cover" />
                  ) : (
                    <span className="text-[#6b705c]">Pick the {name}</span>
                  )}
                  <span className="absolute left-2 top-2 rounded-md bg-[#174734] px-2 py-0.5 text-xs font-bold text-white">
                    {name === "before" ? "Before" : "After"}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={isPending || !picked.before || !picked.after}
              onClick={save}
              className={buttonClass("primary")}
            >
              {isPending ? "Saving" : "Use on website"}
            </button>
            <button
              type="button"
              disabled={isPending || (!picked.before && !picked.after)}
              onClick={() => {
                setPicked({ before: picked.after, after: picked.before });
                setSlot(picked.before && picked.after ? slot : other[slot]);
              }}
              className={buttonClass("secondary")}
            >
              Swap
            </button>
          </div>
        </div>
        {error && <p className="mt-3 text-sm font-semibold text-red-700">{error}</p>}
      </Card>

      {days.map((day) => (
        <Card key={day.label} title={day.label}>
          <div className="grid grid-cols-3 gap-3 sm:grid-cols-4 xl:grid-cols-6">
            {day.photos.map((photo) => {
              const as = picked.before === photo.photoPath ? "Before" : picked.after === photo.photoPath ? "After" : null;
              return (
                <button
                  key={photo.photoPath}
                  type="button"
                  onClick={() => pick(photo.photoPath)}
                  aria-label={`Use as the ${slot} photo`}
                  className={`relative aspect-square overflow-hidden rounded-xl border-2 bg-[#f5f4ef] ${
                    as ? "border-[#d4af37]" : "border-transparent hover:border-[#174734]"
                  }`}
                >
                  <Image src={photo.photoUrl} alt="" fill sizes="256px" className="object-cover" />
                  {as && (
                    <span className="absolute left-2 top-2 rounded-md bg-[#174734] px-2 py-0.5 text-xs font-bold text-white">
                      {as}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </Card>
      ))}
    </>
  );
}
