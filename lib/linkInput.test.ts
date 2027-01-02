import { describe, expect, it } from "vitest";
import { readLinkInput } from "./linkInput";

describe("readLinkInput", () => {
  it("tidies what was typed", () => {
    expect(readLinkInput({ name: " Yard signs ", slug: " Yard Signs! ", destination: "valleyturfrevival.com/quote" })).toEqual({
      name: "Yard signs",
      slug: "yard-signs",
      destination: "https://valleyturfrevival.com/quote",
    });
    expect(readLinkInput({ name: "A", slug: "a", destination: "http://x.co" })).toMatchObject({ destination: "http://x.co" });
  });
  it("says what's missing", () => {
    expect(readLinkInput({ name: "", slug: "a", destination: "x.co" })).toHaveProperty("error");
    expect(readLinkInput({ name: "A", slug: "!!", destination: "x.co" })).toHaveProperty("error");
    for (const destination of ["", "nope", "https://"]) expect(readLinkInput({ name: "A", slug: "a", destination })).toHaveProperty("error");
  });
});
