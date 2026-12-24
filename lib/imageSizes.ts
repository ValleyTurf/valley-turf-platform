// The sizes we resize photos to ourselves (Ryan, 2026-12-24). Vercel's
// free plan resizes a fixed number of images a month; the galleries went
// past it and every new photo on the website failed to load. Now
// next/image points at app/photo, which makes each size once and keeps it.
//
// next.config.ts hands these same widths to next/image, so nothing asks
// for a size that isn't here. Pure: the browser loads this file too.
export const PHOTO_WIDTHS = [400, 800, 1200, 1920] as const;

const JOB_PHOTOS = "/storage/v1/object/public/visit-photos/";
const RESIZABLE = /\.(jpe?g|png|webp)$/i;

export function photoSrc(src: string, width: number): string {
  const size = PHOTO_WIDTHS.find((w) => w >= width) ?? PHOTO_WIDTHS[PHOTO_WIDTHS.length - 1];
  if (!RESIZABLE.test(src)) return src;
  if (src.startsWith("/images/")) return `/photo/${size}/site${src}`;
  const at = src.indexOf(JOB_PHOTOS);
  return at > 0 ? `/photo/${size}/job/${src.slice(at + JOB_PHOTOS.length)}` : src;
}

export type PhotoRequest = { width: number; kind: "job" | "site"; path: string };

// Reads "/photo/<width>/<job|site>/<path>" back, or null for anything
// that isn't one of our photos at one of our sizes.
export function readPhotoRequest(width: string, parts: string[]): PhotoRequest | null {
  const size = PHOTO_WIDTHS.find((w) => String(w) === width);
  const [kind, ...rest] = parts;
  if (!size || (kind !== "job" && kind !== "site") || rest.length === 0) return null;

  let segments: string[];
  try {
    segments = rest.map((s) => decodeURIComponent(s));
  } catch {
    return null;
  }
  if (segments.some((s) => !/^[\w=+ .-]+$/.test(s) || s.startsWith("."))) return null;

  const path = segments.join("/");
  if (!RESIZABLE.test(path) || (kind === "site" && segments[0] !== "images")) return null;
  // Our own small copies aren't originals.
  if (kind === "job" && segments[0] === SMALL_COPIES) return null;
  return { width: size, kind, path };
}

const SMALL_COPIES = "sized";

export function smallCopyPath(path: string, width: number): string {
  return `${SMALL_COPIES}/${width}/${path}.webp`;
}

// The photo and every small copy of it, for deleting.
export function withSmallCopies(paths: string[]): string[] {
  return paths.flatMap((p) => [p, ...PHOTO_WIDTHS.map((w) => smallCopyPath(p, w))]);
}
