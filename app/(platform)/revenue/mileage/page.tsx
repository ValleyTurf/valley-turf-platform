import { redirect } from "next/navigation";

// The mileage log now lives on the Truck page (Mileage tab); this keeps old
// links and bookmarks working.
export default function MileageRedirect() {
  redirect("/equipment/truck?tab=mileage");
}
