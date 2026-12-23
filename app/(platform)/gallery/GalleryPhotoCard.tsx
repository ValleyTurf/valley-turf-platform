"use client";

import Image from "next/image";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { GalleryPhoto } from "@/lib/featuredGalleryPhotos";
import { buttonClass } from "@/app/components/ui";
import { featurePhotoAction, unfeaturePhotoAction } from "./actions";

export default function GalleryPhotoCard({ photo }: { photo: GalleryPhoto }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleToggle() {
    setError(null);
    startTransition(async () => {
      const result = photo.featured
        ? await unfeaturePhotoAction(photo.photoPath)
        : await featurePhotoAction(photo.jobberClientId, photo.sourceId, photo.photoPath);
      if (result.error) {
        setError(result.error);
        return;
      }
      router.refresh();
    });
  }

  const taken = photo.takenAt
    ? new Date(photo.takenAt).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
        timeZone: "America/Phoenix",
      })
    : null;

  return (
    <div className="overflow-hidden rounded-xl border border-[#e7e2d5] bg-white">
      <a
        href={photo.photoUrl}
        target="_blank"
        rel="noopener noreferrer"
        title="Open full size"
        className="relative block aspect-square bg-[#f5f4ef]"
      >
        <Image
          src={photo.photoUrl}
          alt={`Turf photo for ${photo.customerName}`}
          fill
          sizes="256px"
          className="object-cover"
        />
      </a>
      <div className="space-y-2 p-2.5">
        <div>
          <p className="truncate text-sm font-semibold">{photo.customerName}</p>
          <p className="truncate text-xs text-[#6b705c]">{[photo.city, taken].filter(Boolean).join(", ")}</p>
        </div>
        {error && <p className="text-xs font-semibold text-red-700">{error}</p>}
        <button
          type="button"
          onClick={handleToggle}
          disabled={isPending}
          className={`w-full ${buttonClass(photo.featured ? "secondary" : "primary", "sm")}`}
        >
          {isPending ? "Saving" : photo.featured ? "Take off website" : "Use on website"}
        </button>
      </div>
    </div>
  );
}
