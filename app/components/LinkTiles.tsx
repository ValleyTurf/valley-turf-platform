// The tiles on Reports and Settings. As many across as fit, with the icon
// and title on one line (Ryan, 2026-12-26: no scrolling to find one).
import Link from "@/app/components/Link";
import type { IconName } from "@/app/components/icons";
import { TileIcon } from "@/app/components/ui";

export type LinkTile = { title: string; description: string; href: string; icon: IconName };

export default function LinkTiles({ tiles }: { tiles: LinkTile[] }) {
  return (
    <section className="mt-5 grid grid-cols-[repeat(auto-fill,minmax(min(260px,100%),1fr))] gap-3">
      {tiles.map((tile) => (
        <Link
          key={tile.href}
          href={tile.href}
          className="rounded-2xl bg-white p-4 shadow transition hover:-translate-y-0.5 hover:shadow-md"
        >
          <h2 className="flex items-center gap-2.5 font-bold leading-tight">
            <TileIcon name={tile.icon} size="sm" />
            {tile.title}
          </h2>
          <p className="mt-2 text-sm text-[#6b705c]">{tile.description}</p>
        </Link>
      ))}
    </section>
  );
}
