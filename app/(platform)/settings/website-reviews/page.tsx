export const dynamic = "force-dynamic";
export const revalidate = 0;

// Settings > Website Reviews (migration 142; Ryan, 2026-12-15): pick the
// Google reviews the website shows. Google's current Places API only
// returns 5 reviews it considers most relevant (not the newest), so
// newer ones like Kelsey Burkhart's never came through on their own.
import Link from "@/app/components/Link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/currentUser";
import { listFeaturedReviews } from "@/lib/websiteReviews";
import WebsiteReviewsManager from "./WebsiteReviewsManager";

export default async function WebsiteReviewsSettingsPage() {
  const user = await getCurrentUser();
  if (!user || user.role === "staff") redirect("/settings");

  const reviews = await listFeaturedReviews();

  return (
    <main className="px-4 py-6 sm:p-8" style={{ minHeight: "100vh", background: "#faf9f4" }}>
      <div style={{ maxWidth: "900px", margin: "0 auto" }}>
        <div style={{ marginBottom: "24px" }}>
          <Link href="/settings" style={{ color: "#6b705c", fontSize: "13px", textDecoration: "none" }}>
            ← Settings
          </Link>
          <h1 style={{ margin: "8px 0 8px", fontSize: "32px", color: "#174734" }}>Website Reviews</h1>
          <p style={{ margin: 0, color: "#6b705c", fontSize: "16px" }}>
            Choose which Google reviews appear on valleyturfrevival.com, in order. The homepage shows the
            first 3. If none are picked, the site shows the reviews Google sends on its own. The star
            rating and review count always come live from Google.
          </p>
        </div>

        <WebsiteReviewsManager reviews={reviews} />
      </div>
    </main>
  );
}
