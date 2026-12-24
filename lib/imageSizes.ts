// The sizes we resize photos to ourselves (Ryan, 2026-12-24). Vercel's
// free plan resizes a fixed number of images a month; the galleries went
// past it and every new photo on the website failed to load. Now
// next/image points at app/photo, which makes each size once and keeps it.
//
// next.config.ts hands these same widths to next/image, so nothing asks
// for a size that isn't here. Pure: the browser loads this file too.
//
// Job photos are resized by app/photo. The website's own pictures
// (public/images) are resized ahead of time by scripts/size-images.mjs, so
// showing them runs no code at all.
import widths from "./photoWidths.json";

export const PHOTO_WIDTHS: number[] = widths;

const JOB_PHOTOS = "/storage/v1/object/public/visit-photos/";
const SITE_IMAGES = "/images/";
const RESIZABLE = /\.(jpe?g|png|webp)$/i;

export function photoSrc(src: string, width: number): string {
  const size = PHOTO_WIDTHS.find((w) => w >= width) ?? PHOTO_WIDTHS[PHOTO_WIDTHS.length - 1];
  if (!RESIZABLE.test(src)) return src;
  if (src.startsWith(SITE_IMAGES)) return `${SITE_IMAGES}sized/${size}/${src.slice(SITE_IMAGES.length)}.webp`;
  const at = src.indexOf(JOB_PHOTOS);
  return at > 0 ? `/photo/${size}/${src.slice(at + JOB_PHOTOS.length)}` : src;
}

export type PhotoRequest = { width: number; path: string };

// Reads "/photo/<width>/<path>" back, or null for anything
// that isn't one of our photos at one of our sizes.
export function readPhotoRequest(width: string, parts: string[]): PhotoRequest | null {
  const size = PHOTO_WIDTHS.find((w) => String(w) === width);
  if (!size || parts.length === 0) return null;

  let segments: string[];
  try {
    segments = parts.map((s) => decodeURIComponent(s));
  } catch {
    return null;
  }
  if (segments.some((s) => !/^[\w=+ .-]+$/.test(s) || s.startsWith("."))) return null;

  const path = segments.join("/");
  // Our own small copies aren't originals.
  if (!RESIZABLE.test(path) || segments[0] === SMALL_COPIES) return null;
  return { width: size, path };
}

const SMALL_COPIES = "sized";

export function smallCopyPath(path: string, width: number): string {
  return `${SMALL_COPIES}/${width}/${path}.webp`;
}

// The photo and every small copy of it, for deleting.
export function withSmallCopies(paths: string[]): string[] {
  return paths.flatMap((p) => [p, ...PHOTO_WIDTHS.map((w) => smallCopyPath(p, w))]);
}
