export function takenLabel(takenAt: string | null): string | null {
  if (!takenAt) return null;
  return new Date(takenAt).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "America/Phoenix",
  });
}
