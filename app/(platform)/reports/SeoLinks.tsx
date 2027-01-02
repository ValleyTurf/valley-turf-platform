// Website & SEO, Website & Speed and Map Rankings: each has buttons to the
// other two, in the same spot.
import Link from "@/app/components/Link";
import { buttonClass } from "@/app/components/ui";

const PAGES = [
  { href: "/reports/showing-up", name: "Website & SEO" },
  { href: "/reports/website", name: "Website & Speed" },
  { href: "/reports/map-rankings", name: "Map Rankings" },
];

export default function SeoLinks({ on }: { on: string }) {
  return PAGES.filter((page) => page.name !== on).map((page) => (
    <Link key={page.href} href={page.href} className={buttonClass("secondary")}>
      {page.name}
    </Link>
  ));
}
