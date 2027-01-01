import { redirect } from "next/navigation";

// Removed 2027-01-01: it repeated the Dashboard, Crew Status and Customer
// Intelligence. Old links land on the Dashboard.
export default function CommandCenterPage() {
  redirect("/dashboard");
}
