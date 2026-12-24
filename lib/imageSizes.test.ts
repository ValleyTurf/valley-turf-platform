import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { PHOTO_WIDTHS, photoSrc, readPhotoRequest, smallCopyPath, withSmallCopies } from "./imageSizes";

const base = "https://abc.supabase.co/storage/v1/object/public/visit-photos/";
const job = "Z2lkOi8vSm9iYmVyL1Zpc2l0LzE5NzE=/0144e0f8-3c40.jpg";

describe("photoSrc", () => {
  it("uses our own small copies of job photos and site images", () => {
    expect(photoSrc(base + job, 400)).toBe(`/photo/400/${job}`);
    expect(photoSrc("/images/hero/hero-1.jpg", 900)).toBe("/images/sized/1600/hero/hero-1.jpg.webp");
    expect(photoSrc("/images/hero/hero-1.jpg", 9999)).toBe("/images/sized/1600/hero/hero-1.jpg.webp");
  });
  it("leaves everything else alone", () => {
    expect(photoSrc("/branding/logo.svg", 400)).toBe("/branding/logo.svg");
    expect(photoSrc("https://example.com/a.jpg", 400)).toBe("https://example.com/a.jpg");
  });
});

describe("readPhotoRequest", () => {
  const read = (url: string) => {
    const [, , width, ...parts] = url.split("/");
    return readPhotoRequest(width, parts);
  };
  it("reads back what photoSrc wrote, encoded or not", () => {
    expect(read(photoSrc(base + job, 800))).toEqual({ width: 800, path: job });
    expect(read(`/photo/800/${job.replace("=", "%3D")}`)).toEqual({ width: 800, path: job });
  });
  it("turns away odd sizes, other files and climbing out", () => {
    expect(read(`/photo/401/${job}`)).toBeNull();
    expect(read("/photo/400/a/..%2f..%2fsecret.jpg")).toBeNull();
    expect(read("/photo/400/a/../a.jpg")).toBeNull();
    expect(read("/photo/400/a/notes.pdf")).toBeNull();
    expect(read("/photo/400/%E0%A4%A/a.jpg")).toBeNull();
    expect(read(`/photo/400/${smallCopyPath(job, 400)}`)).toBeNull();
  });
});

describe("withSmallCopies", () => {
  it("lists the photo and all its copies", () => {
    expect(withSmallCopies(["a/b.jpg"]).length).toBe(1 + PHOTO_WIDTHS.length);
    expect(withSmallCopies(["a/b.jpg"])[1]).toBe("sized/400/a/b.jpg.webp");
  });
});

describe("the website's own pictures", () => {
  // Missing one? Run: node scripts/size-images.mjs
  it("all have their small copies", () => {
    const pictures = readdirSync("public/images", { recursive: true })
      .map((f) => String(f).replaceAll("\\", "/"))
      .filter((f) => !f.startsWith("sized/") && /\.(jpe?g|png|webp)$/i.test(f));
    const missing = pictures.flatMap((f) =>
      PHOTO_WIDTHS.map((w) => photoSrc(`/images/${f}`, w)).filter((copy) => !existsSync(join("public", copy)))
    );
    expect(pictures.length > 0).toBe(true);
    expect(missing).toEqual([]);
  });
});
