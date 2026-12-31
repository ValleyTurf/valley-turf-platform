import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isCustomerLink } from "@/lib/customerLinks";

describe("isCustomerLink", () => {
  it("covers every page opened by a token link", () => {
    const app = join(process.cwd(), "app");
    const pages = readdirSync(app).filter((dir) => existsSync(join(app, dir, "[token]")));
    expect(pages).toContain("rate");
    for (const page of pages) expect(isCustomerLink(`/${page}/abc`), `/${page} would ask customers to log in`).toBe(true);
  });
  it("keeps staff pages private", () => {
    for (const path of ["/rate", "/payments", "/customers/abc", "/quotes/abc", "/reports"]) expect(isCustomerLink(path)).toBe(false);
  });
});
