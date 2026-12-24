export const dynamic = "force-dynamic";

// Make a before and after from two photos of one customer. Opened from a
// photo on Marketing > Photo Gallery, which starts as the "before".
import Link from "@/app/components/Link";
import { notFound } from "next/navigation";
import { PageHeader, PageShell, buttonClass } from "@/app/components/ui";
import { getGalleryPhotos } from "@/lib/featuredGalleryPhotos";
import PairPicker from "./PairPicker";

export default async function PairPage({
  searchParams,
}: {
  searchParams: Promise<{ client?: string; photo?: string; city?: string }>;
}) {
  const { client, photo, city } = await searchParams;
  if (!client) notFound();

  const photos = await getGalleryPhotos(client);
  if (photos.length === 0) notFound();

  const back = city ? `/gallery?city=${encodeURIComponent(city)}` : "/gallery";
  const start = photos.some((p) => p.photoPath === photo) ? (photo ?? null) : null;

  return (
    <PageShell>
      <PageHeader
        kicker="Before and after"
        title={photos[0].customerName}
        actions={
          <Link href={back} className={buttonClass("secondary")}>
            Back to gallery
          </Link>
        }
      />
      <PairPicker photos={photos} clientId={client} startWith={start} back={back} />
    </PageShell>
  );
}
