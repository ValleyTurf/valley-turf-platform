import { describe, expect, it } from "vitest";
import { photoSrc, readPhotoRequest, smallCopyPath, withSmallCopies } from "./imageSizes";

const base = "https://abc.supabase.co/storage/v1/object/public/visit-photos/";
const job = "Z2lkOi8vSm9iYmVyL1Zpc2l0LzE5NzE=/0144e0f8-3c40.jpg";

describe("photoSrc", () => {
  it("points job photos and site images at our own resizer", () => {
    expect(photoSrc(base + job, 400)).toBe(`/photo/400/job/${job}`);
    expect(photoSrc("/images/hero/hero-1.jpg", 1900)).toBe("/photo/1920/site/images/hero/hero-1.jpg");
    expect(photoSrc("/images/hero/hero-1.jpg", 9999)).toBe("/photo/1920/site/images/hero/hero-1.jpg");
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
    expect(read(photoSrc(base + job, 800))).toEqual({ width: 800, kind: "job", path: job });
    expect(read(`/photo/800/job/${job.replace("=", "%3D")}`)).toEqual({ width: 800, kind: "job", path: job });
    expect(read("/photo/400/site/images/gallery/gallery-1.jpg")).toEqual({
      width: 400,
      kind: "site",
      path: "images/gallery/gallery-1.jpg",
    });
  });
  it("turns away odd sizes, other folders and climbing out", () => {
    expect(read(`/photo/401/job/${job}`)).toBeNull();
    expect(read("/photo/400/site/other/a.jpg")).toBeNull();
    expect(read("/photo/400/site/images/..%2f..%2fsecret.jpg")).toBeNull();
    expect(read("/photo/400/site/images/../a.jpg")).toBeNull();
    expect(read("/photo/400/job/a/notes.pdf")).toBeNull();
    expect(read("/photo/400/job/%E0%A4%A/a.jpg")).toBeNull();
    expect(read(`/photo/400/job/${smallCopyPath(job, 400)}`)).toBeNull();
  });
});

describe("withSmallCopies", () => {
  it("lists the photo and all four copies", () => {
    expect(withSmallCopies(["a/b.jpg"]).length).toBe(5);
    expect(withSmallCopies(["a/b.jpg"])[1]).toBe("sized/400/a/b.jpg.webp");
  });
});
