import { permanentRedirect } from "next/navigation";
import { getPageArea } from "../../../serviceAreas";

// Service x city combo pages were retired 2026-12-15 (SEO cleanup): ~66
// near-identical pages read as thin "doorway" content to Google. Old
// links and anything Google already indexed get a permanent redirect --
// to that city's page when it still has one, otherwise to the service.
export default async function RetiredServiceCityPage({
  params,
}: {
  params: Promise<{ service: string; city: string }>;
}) {
  const { service, city } = await params;
  permanentRedirect(getPageArea(city) ? `/service-areas/${city}` : `/services/${service}`);
}
