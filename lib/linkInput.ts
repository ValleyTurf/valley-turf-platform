// What was typed for a link or QR code, tidied up. Pure, so it's tested.
export type LinkInput = { name: string; slug: string; destination: string };

export const linkEnding = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_-]/g, "");

export function readLinkInput(raw: { name: string; slug: string; destination: string }): LinkInput | { error: string } {
  const name = raw.name.trim();
  const slug = linkEnding(raw.slug);
  const typed = raw.destination.trim();
  const destination = /^https?:\/\//i.test(typed) ? typed : `https://${typed}`;
  if (!name) return { error: "Give it a name." };
  if (!slug) return { error: "Type a link ending, like yardsigns." };
  if (!typed || !URL.canParse(destination) || !new URL(destination).hostname.includes(".")) return { error: "Goes To has to be a web address." };
  return { name, slug, destination };
}
