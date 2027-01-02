// "Dec 26" for anything recent, "Dec 26, 2025" once it's old enough that the
// year matters (about ten months either way).
const NEAR = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const FAR = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

export function shortDay(date: string | null | undefined, today: string): string {
  const day = (date ?? "").slice(0, 10);
  const time = Date.parse(day);
  if (!Number.isFinite(time)) return "-";
  const far = Math.abs(time - Date.parse(today)) > 300 * 86_400_000;
  return (far ? FAR : NEAR).format(time);
}
