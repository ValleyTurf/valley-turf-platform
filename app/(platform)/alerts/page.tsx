import { redirect } from "next/navigation";

// Removed 2027-01-01: low margins are flagged on Job Costing Analytics.
export default function AlertsPage() {
  redirect("/job-costing-analytics");
}
