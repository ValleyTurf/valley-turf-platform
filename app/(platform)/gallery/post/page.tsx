export const dynamic = "force-dynamic";

// Turns a before and after, or one website photo, into a finished picture
// and caption to post anywhere (Ryan, 2026-12-24). Nothing is sent from
// here: it's downloaded, or shared from a phone.
import Link from "@/app/components/Link";
import { notFound } from "next/navigation";
import { PageHeader, PageShell, buttonClass } from "@/app/components/ui";
import { SERVICE_AREAS } from "@/app/site/serviceAreas";
import { listBeforeAfterPairs } from "@/lib/beforeAfter";
import { getGalleryPhotos } from "@/lib/featuredGalleryPhotos";
import PostMaker from "./PostMaker";

export default async function MakePostPage({
  searchParams,
}: {
  searchParams: Promise<{ pair?: string; client?: string; photo?: string }>;
}) {
  const { pair: pairId, client, photo: photoPath } = await searchParams;

  let images: { url: string; label: string | null }[] = [];
  let city: string | null = null;

  if (pairId) {
    const pair = (await listBeforeAfterPairs()).find((p) => p.id === pairId);
    if (pair) {
      images = [
        { url: pair.beforeUrl, label: "Before" },
        { url: pair.afterUrl, label: "After" },
      ];
      city = pair.city;
    }
  } else if (client && photoPath) {
    // Only photos already picked for the website.
    const photo = (await getGalleryPhotos(client)).find((p) => p.photoPath === photoPath && p.featured);
    if (photo) {
      images = [{ url: photo.photoUrl, label: null }];
      city = photo.city;
    }
  }
  if (images.length === 0) notFound();

  const name = SERVICE_AREAS.find((a) => a.name.toLowerCase() === city?.toLowerCase())?.name ?? city;

  return (
    <PageShell>
      <PageHeader
        kicker="Photo Gallery"
        title="Make a post"
        actions={
          <Link href={pairId ? "/gallery?view=pairs" : "/gallery?view=website"} className={buttonClass("secondary")}>
            Back to gallery
          </Link>
        }
      />
      <PostMaker images={images} city={name} />
    </PageShell>
  );
}
