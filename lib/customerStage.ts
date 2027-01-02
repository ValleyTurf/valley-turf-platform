// Which section of Customers someone is in, and their color on the Customer
// Map. Pure, so it's tested; lib/customerStages.ts reads the data.
export type Stage = "plan" | "recent" | "past" | "never";

const YEAR = 365 * 86_400_000;

export function customerStage(input: { plans: number; lastVisit: string | null; nextVisit: string | null; paid: boolean }, today: string): Stage {
  if (input.plans > 0) return "plan";
  if (input.nextVisit) return "recent";
  if (input.lastVisit) return Date.parse(today) - Date.parse(input.lastVisit) <= YEAR ? "recent" : "past";
  // Paid for something from before visits were kept here.
  return input.paid ? "past" : "never";
}
