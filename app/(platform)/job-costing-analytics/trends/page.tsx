import { redirect } from "next/navigation";

// Removed 2027-01-01: each month next to the year before is on Revenue.
export default function SeasonalTrendsPage() {
  redirect("/revenue");
}
