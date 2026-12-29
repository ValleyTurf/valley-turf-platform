import { describe, expect, it } from "vitest";
import { driveFileName, fileSize, fromDriveFileName, KEEP_FREE_BYTES, roomLeft } from "./fileCopyLogic";

describe("file names in Drive", () => {
  it.each([
    ["visit-photos", "Z2lkOi8v=/640e9622-bd80.jpg"],
    ["books-documents", "2025/Balance sheet 100% final__v2.pdf"],
    ["lead-photos", "a/_/b_c/%5F__/x.png"],
  ])("comes back the same: %s %s", (bucket, path) => {
    const name = driveFileName(bucket, path);
    expect(name).not.toContain("/");
    expect(fromDriveFileName(name)).toEqual({ bucket, path });
  });

  it("ignores files that aren't ours", () => {
    expect(fromDriveFileName("notes.txt")).toBeNull();
  });
});

describe("room in Drive", () => {
  it("keeps a gigabyte free for email", () => {
    expect(roomLeft({ limit: String(15 * 1024 ** 3), usage: String(4 * 1024 ** 3) })).toBe(10 * 1024 ** 3);
    expect(roomLeft({ limit: String(KEEP_FREE_BYTES), usage: "5" })).toBe(0);
  });

  it("knows when there's no limit", () => {
    expect(roomLeft({ usage: "5" })).toBeNull();
  });

  it("reads sizes plainly", () => {
    expect(fileSize(2.44 * 1024 ** 3)).toBe("2.4 GB");
    expect(fileSize(300 * 1024 ** 2)).toBe("300 MB");
    expect(fileSize(10)).toBe("1 MB");
  });
});
