// Something for a timer to open every few minutes so the CRM's server
// doesn't go to sleep during the day: the first page after about six quiet
// minutes took 1.4 to 3.6 seconds to answer instead of 0.3 (2026-12-25).
// Public, and shows nothing. Reads the small permissions table so the
// database connection is ready too.
import { getRolePermissions } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export default async function AwakePage() {
  await getRolePermissions().catch(() => null);
  return <p>Awake</p>;
}
