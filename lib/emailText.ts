// Turns an email into just the words someone typed. Shared by replies to
// CRM emails (Resend webhook) and Gmail (lib/gmail.ts).

// Strips tags for the rare reply that has HTML but no plain-text part --
// good enough for a Contact History summary line, not meant to be a
// faithful render. Block-level boundaries become newlines (rather than
// collapsing everything to single spaces) specifically so
// stripQuotedReplyText below still has line breaks to work with.
export function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|li|tr|blockquote)>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;/gi, "'")
    .replace(/&amp;/gi, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// Mail clients prepend the entire quoted thread below a reply (e.g.
// "On Fri, Sep 4 ... wrote: > ..."). Since every earlier message in the
// conversation already has its own separate Contact History entry,
// keeping the quoted copy here would just duplicate what's already
// shown in an older entry a few rows down -- so only the text before
// the quote marker (what the customer actually typed this time) is kept.
//
// The "On <date> ... wrote:" citation is searched for ANYWHERE in the
// text, not just as a standalone line -- an earlier version of this
// required it to be the entire line by itself, which silently never
// matched in production because Gmail ran it directly onto the end of
// the customer's typed reply with no line break in between ("Did you
// get my last message? On Fri, Sep 4, 2026 ... wrote:"). The other
// markers (">" quote lines, Outlook's separators) are still checked
// per-line, since those genuinely only ever start a line.
//
// "s" (dotAll) flag is required here too -- plain-text emails commonly
// hard-wrap around 76-78 characters, and this citation line easily runs
// past that (it wrapped mid-phrase, right before the email address, in
// the exact production reply that exposed this: "...Valley Turf
// Revival \n<invoices@...> wrote:"). Without dotAll, "." never matches
// the newline the wrap introduced, so the whole pattern silently failed
// on any citation long enough to wrap -- which is most of them, since
// they always include a full name and email address.
export function stripQuotedReplyText(text: string): string {
  const boundaryPattern = new RegExp(
    [
      String.raw`\bOn\s.{5,160}?\bwrote:`, // "On Fri, Sep 4, 2026 at 4:36 PM ... wrote:" -- anywhere in the text, spanning wrapped lines
      String.raw`^[ \t]*>`, // a line beginning with the ">" quote marker
      String.raw`^-{2,}\s*Original Message\s*-{2,}\s*$`, // Outlook-style separator
      String.raw`^From:\s.+`, // Outlook-style quoted headers block
    ].join("|"),
    "ims"
  );

  const match = text.match(boundaryPattern);

  return match && typeof match.index === "number"
    ? text.slice(0, match.index).trim()
    : text.trim();
}
