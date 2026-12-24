import Image from "next/image";
import { BeforeAfterCard } from "@/app/site/BeforeAfterCard";
import type { QuoteTrust } from "@/lib/quoteTrust";

export default function TrustSection({ trust }: { trust: QuoteTrust }) {
  const { pairs, photos, reviews, photoCity } = trust;
  const oldName = reviews.some((r) => /golden turf/i.test(r.quote));

  return (
    <div className="mt-10 space-y-10">
      <ul className="flex flex-wrap justify-center gap-2 text-sm font-semibold">
        <li className="rounded-full bg-white px-4 py-2 shadow-sm">
          <span aria-hidden className="text-[#e0a800]">
            ★
          </span>{" "}
          {trust.rating.toFixed(1)} from {trust.reviewCount} Google reviews
        </li>
        <li className="rounded-full bg-white px-4 py-2 shadow-sm">Insured</li>
      </ul>

      {(pairs.length > 0 || photos.length > 0) && (
        <section>
          <h2 className="text-center text-xl font-bold">
            {photoCity ? `Turf we've cleaned in ${photoCity}` : "Turf we've cleaned"}
          </h2>
          <div className="mt-4 space-y-3">
            {pairs.map((pair) => (
              <BeforeAfterCard key={pair.id} pair={pair} className="aspect-[4/3] rounded-2xl" />
            ))}
            {photos.length > 0 && (
              <div className="grid grid-cols-3 gap-2">
                {photos.map((photo) => (
                  <div key={photo.url} className="relative aspect-square overflow-hidden rounded-xl">
                    <Image
                      src={photo.url}
                      alt={`Artificial turf cleaned by Valley Turf Revival${photo.city ? ` in ${photo.city}, AZ` : ""}`}
                      fill
                      sizes="(min-width: 640px) 190px, 33vw"
                      className="object-cover"
                    />
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {reviews.length > 0 && (
        <section>
          <h2 className="text-center text-xl font-bold">What customers say</h2>
          <div className="mt-4 space-y-3">
            {reviews.map((review) => (
              <figure key={review.name} className="rounded-2xl bg-white p-5 shadow-sm">
                <blockquote className="text-sm leading-6">&ldquo;{review.quote}&rdquo;</blockquote>
                <figcaption className="mt-2 text-sm font-bold">{review.name}</figcaption>
              </figure>
            ))}
          </div>
          {oldName && (
            <p className="mt-3 text-center text-xs text-[#6b705c]">
              Golden Turf Care was our name before Valley Turf Revival.
            </p>
          )}
        </section>
      )}
    </div>
  );
}
