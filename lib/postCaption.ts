// Captions for Marketing > Photo Gallery > Make a post. Pure, no server
// imports. Only says what's true of any job photo: no prices, no claims
// about what was wrong with the yard, never a customer's name.
import { SITE_URL } from "@/app/site/config";

export type PostPlace = "facebook" | "instagram" | "tiktok" | "nextdoor" | "google";

export const POST_PLACES: { value: PostPlace; label: string }[] = [
  { value: "facebook", label: "Facebook" },
  { value: "instagram", label: "Instagram" },
  { value: "tiktok", label: "TikTok" },
  { value: "nextdoor", label: "Nextdoor" },
  { value: "google", label: "Google listing" },
];

// Links in a caption can't be tapped on these; people use the bio link.
export const LINK_IN_BIO: ReadonlySet<PostPlace> = new Set(["instagram", "tiktok"]);

// Tagged so a quote request from the post shows its source on Leads and
// Marketing Return (lib/leadAttributionLogic.ts).
export function postLink(place: PostPlace): string {
  return `${SITE_URL}/our-work?utm_source=${place}&utm_medium=social`;
}

// The small line on the picture, under our name. Google can reject a post
// with a phone number, and shows our contact buttons itself.
export function postTagline(place: PostPlace): string {
  return place === "google" ? "Artificial turf cleaning" : "valleyturfrevival.com   (480) 331-4596";
}

const PAIR = [
  (where: string) => `Before and after${where}. Same turf, just cleaned.`,
  (where: string) => `Think your turf is worn out? It may just need a good cleaning. Here's a yard${where}, before and after.`,
  (where: string) => `A good cleaning goes a long way. Before and after${where}.`,
];
const SINGLE = [
  (where: string) => `Fresh, clean turf${where}.`,
  (where: string) => `Cleaned, brushed and ready to enjoy${where}.`,
  (where: string) => `When was your turf last cleaned? Here's a yard we took care of${where}.`,
];
export const CAPTION_COUNT = PAIR.length;

export function postCaption(input: {
  place: PostPlace;
  city: string | null;
  isPair: boolean;
  variant: number;
}): string {
  const where = input.city ? ` in ${input.city}` : "";
  const lines = input.isPair ? PAIR : SINGLE;
  const parts = [lines[input.variant % lines.length](where)];

  if (LINK_IN_BIO.has(input.place)) parts.push("Free quotes, link in bio.");
  // Google adds its own button and can reject posts with a phone number.
  else if (input.place === "google") parts.push("Request a free quote on our website.");
  else parts.push(`Free quotes: ${postLink(input.place)}\nOr call or text (480) 331-4596`);

  if (LINK_IN_BIO.has(input.place)) {
    const cityTag = input.city ? ` #${input.city.toLowerCase().replace(/[^a-z0-9]/g, "")}az` : "";
    parts.push(`#artificialturf #turfcleaning #petfriendlyyard${cityTag} #valleyturfrevival`);
  }
  return parts.join("\n\n");
}
