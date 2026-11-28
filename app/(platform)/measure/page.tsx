export const dynamic = "force-dynamic";
export const revalidate = 0;

// Yard measuring tool: outline the turf on a satellite map to get its square
// footage for a quote. Opened from a lead or customer (address and saved
// result come from there), or on its own with ?address=.
import Link from "next/link";
import { supabaseServer } from "@/lib/supabase-server";
import MeasureClient from "./MeasureClient";

type Props = {
  searchParams: Promise<{ leadId?: string; customerId?: string; address?: string }>;
};

type Subject = {
  name: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  backHref: string | null;
  quoteHref: string;
};

function toCoord(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

async function loadSubject(params: Awaited<Props["searchParams"]>): Promise<Subject> {
  const leadId = params.leadId?.trim();
  const customerId = params.customerId?.trim();

  if (leadId) {
    const { data } = await supabaseServer
      .from("leads")
      .select("first_name, last_name, address, city, state, zip, address_formatted, address_lat, address_lng")
      .eq("id", leadId)
      .maybeSingle();

    if (data) {
      const name = [data.first_name, data.last_name].filter(Boolean).join(" ") || "Lead";
      const address =
        (data.address_formatted as string | null) ||
        [data.address, data.city, data.state, data.zip].filter(Boolean).join(", ") ||
        null;

      return {
        name,
        address,
        lat: toCoord(data.address_lat as number | string | null),
        lng: toCoord(data.address_lng as number | string | null),
        backHref: `/leads/${leadId}`,
        quoteHref: `/quotes/new?leadId=${encodeURIComponent(leadId)}`,
      };
    }
  }

  if (customerId) {
    const { data } = await supabaseServer
      .from("customers")
      .select("full_name, first_name, last_name, address_line_1, city, state, postal_code")
      .eq("jobber_client_id", customerId)
      .maybeSingle();

    if (data) {
      const name =
        (data.full_name as string | null) ||
        [data.first_name, data.last_name].filter(Boolean).join(" ") ||
        "Customer";
      const address =
        [data.address_line_1, data.city, data.state, data.postal_code].filter(Boolean).join(", ") || null;

      return {
        name,
        address,
        lat: null,
        lng: null,
        backHref: `/customers/${encodeURIComponent(customerId)}`,
        quoteHref: "/quotes/new",
      };
    }
  }

  return {
    name: "Yard measurement",
    address: params.address?.trim() || null,
    lat: null,
    lng: null,
    backHref: null,
    quoteHref: "/quotes/new",
  };
}

export default async function MeasurePage({ searchParams }: Props) {
  const params = await searchParams;
  const subject = await loadSubject(params);
  const mapsKey = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ?? "";

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-6 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-5xl space-y-5">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-[0.3em] text-[#9c7a20]">
              Valley Turf Revival OS
            </p>
            <h1 className="mt-2 text-3xl font-bold">Measure yard</h1>
            <p className="mt-1 text-[#6b705c]">
              {subject.name}
              {subject.address ? ` - ${subject.address}` : ""}
            </p>
          </div>
          {subject.backHref && (
            <Link
              href={subject.backHref}
              className="rounded-xl border border-[#174734] px-5 py-3 text-center text-sm font-bold transition hover:bg-white"
            >
              Back
            </Link>
          )}
        </header>

        {mapsKey ? (
          <MeasureClient
            mapsKey={mapsKey}
            address={subject.address}
            lat={subject.lat}
            lng={subject.lng}
            leadId={params.leadId?.trim() || null}
            customerId={params.customerId?.trim() || null}
            quoteHref={subject.quoteHref}
          />
        ) : (
          <div className="rounded-2xl border border-[#d4af37] bg-[#fffaf0] p-5 text-sm">
            <p className="font-bold">One-time setup needed</p>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-[#4b5043]">
              <li>In Google Cloud (the project you use for routes), turn on the Maps JavaScript API and the Geocoding API.</li>
              <li>Create a new API key. Under Application restrictions choose Websites and add go.valleyturfrevival.com/*; under API restrictions pick those two APIs.</li>
              <li>In Vercel, add it as NEXT_PUBLIC_GOOGLE_MAPS_API_KEY and redeploy.</li>
            </ol>
          </div>
        )}
      </div>
    </main>
  );
}
