"use client";

import Image from "next/image";
import Link from "@/app/components/Link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { GalleryPhoto } from "@/lib/featuredGalleryPhotos";
import { buttonClass } from "@/app/components/ui";
import { featurePhotoAction, hidePhotosAction, unfeaturePhotoAction, unhidePhotoAction } from "./actions";
import { takenLabel } from "./takenLabel";

export type GalleryView = "review" | "website" | "hidden";

// One page of photos. A photo leaves the screen the moment a button is
// clicked and the save runs behind it, so going through a long list never
// waits. If a save fails the photo comes back with the reason.
export default function GalleryGrid({
  photos,
  view,
  pairClients,
  city,
}: {
  photos: GalleryPhoto[];
  view: GalleryView;
  // Customers with at least two photos, so a before and after is possible.
  pairClients: string[];
  city: string | null;
}) {
  const router = useRouter();
  const [gone, setGone] = useState<ReadonlySet<string>>(new Set());
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [loaded, setLoaded] = useState(photos);

  // New photos from the server: forget the ones no longer in the list, so
  // a photo that's put back later isn't still treated as gone.
  if (loaded !== photos) {
    setLoaded(photos);
    setGone(new Set([...gone].filter((path) => photos.some((p) => p.photoPath === path))));
  }

  const left = photos.filter((p) => !gone.has(p.photoPath));

  async function act(targets: GalleryPhoto[], save: () => Promise<{ error: string | null }>) {
    const paths = targets.map((p) => p.photoPath);
    const isLast = targets.length === left.length;
    setGone((now) => new Set([...now, ...paths]));
    setErrors((now) => Object.fromEntries(Object.entries(now).filter(([path]) => !paths.includes(path))));

    let error: string | null;
    try {
      error = (await save()).error;
    } catch {
      error = "Couldn't save. Check your connection and try again.";
    }
    if (error) {
      const message = error;
      setGone((now) => new Set([...now].filter((path) => !paths.includes(path))));
      setErrors((now) => ({ ...now, ...Object.fromEntries(paths.map((path) => [path, message])) }));
      return;
    }
    // Page cleared: bring in the next photos.
    if (isLast) router.refresh();
  }

  if (left.length === 0) {
    return <p className="p-10 text-center text-sm text-[#6b705c]">Loading more photos</p>;
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-3 xl:grid-cols-5">
        {left.map((photo) => (
          <div key={photo.photoPath} className="overflow-hidden rounded-xl border border-[#e7e2d5] bg-white">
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
                <p className="truncate text-xs text-[#6b705c]">
                  {[photo.city, takenLabel(photo.takenAt)].filter(Boolean).join(", ")}
                </p>
              </div>
              {errors[photo.photoPath] && (
                <p className="text-xs font-semibold text-red-700">{errors[photo.photoPath]}</p>
              )}
              {view === "review" && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      act([photo], () => featurePhotoAction(photo.jobberClientId, photo.sourceId, photo.photoPath))
                    }
                    className={`w-full ${buttonClass("primary", "sm")}`}
                  >
                    Use on website
                  </button>
                  <button
                    type="button"
                    onClick={() => act([photo], () => hidePhotosAction([photo.photoPath]))}
                    className={`w-full ${buttonClass("secondary", "sm")}`}
                  >
                    Don&apos;t use
                  </button>
                  {pairClients.includes(photo.jobberClientId) && (
                    <Link
                      href={`/gallery/pair?${new URLSearchParams({
                        client: photo.jobberClientId,
                        photo: photo.photoPath,
                        ...(city ? { city } : {}),
                      })}`}
                      className={`w-full ${buttonClass("ghost", "sm")}`}
                    >
                      Before &amp; after
                    </Link>
                  )}
                </>
              )}
              {view === "website" && (
                <>
                  <Link
                    href={`/gallery/post?${new URLSearchParams({ client: photo.jobberClientId, photo: photo.photoPath })}`}
                    className={`w-full ${buttonClass("primary", "sm")}`}
                  >
                    Make a post
                  </Link>
                  <button
                    type="button"
                    onClick={() => act([photo], () => unfeaturePhotoAction(photo.photoPath))}
                    className={`w-full ${buttonClass("secondary", "sm")}`}
                  >
                    Take off website
                  </button>
                </>
              )}
              {view === "hidden" && (
                <button
                  type="button"
                  onClick={() => act([photo], () => unhidePhotoAction(photo.photoPath))}
                  className={`w-full ${buttonClass("secondary", "sm")}`}
                >
                  Put back
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
      {view === "review" && (
        <div className="flex justify-center border-t border-[#f0ece2] px-5 py-3.5">
          <button
            type="button"
            onClick={() => act(left, () => hidePhotosAction(left.map((p) => p.photoPath)))}
            className={buttonClass("secondary")}
          >
            Don&apos;t use {left.length === 1 ? "this one" : `any of these ${left.length}`}, show me more
          </button>
        </div>
      )}
    </>
  );
}
