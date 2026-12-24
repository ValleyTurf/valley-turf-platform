export const dynamic = "force-dynamic";
export const revalidate = 0;

// Stripped-down, mobile-first view for field crew: today's stops in the
// order they happen, with just what someone standing at a truck needs —
// time, customer, gate code, special instructions, and a one-tap link to
// navigate there. Deliberately NOT the full /schedule page (that's a
// desktop-oriented multi-view calendar with a map panel meant for office
// use) — this is read-only, no filters, no view switcher, just "what's
// next." Lives under app/(platform) like everything else, so it's
// automatically login-gated by that layout; it has no entry in
// lib/permissionRules.ts's SECTION_PREFIXES, so (same as /schedule) every
// role including staff can reach it without any new permission plumbing.
import { Fragment } from "react";
import Link from "@/app/components/Link";
import { supabaseServer } from "@/lib/supabase-server";
import { getCurrentUser } from "@/lib/currentUser";
import { fetchJobDetails } from "@/lib/jobberJob";
import { haversineMiles } from "@/lib/geoDistance";
import {
  computeRouteLegs,
  HOME_BASE_ADDRESS,
  type RouteWaypoint,
} from "@/lib/googleRoutes";
import { getRolePermissions, isPathAllowedForRole } from "@/lib/permissions";
import CompleteVisitButton from "./CompleteVisitButton";
import MyDayOfflineNotice from "./MyDayOfflineNotice";
import VisitTimer from "./VisitTimer";
import { visitNotePhotoUrl } from "@/lib/visitNotes";
import { fetchTagsByClient } from "@/lib/customerTags";
import { tagClass } from "@/lib/customerTagsLogic";
import { fetchVisitOneTimeChargesForVisits } from "@/lib/visitCharges";
import VisitNoteForm from "./VisitNoteForm";
import OnWayButton from "./OnWayButton";
import CallButton from "./CallButton";
import JobCostQuickEntryForm from "./JobCostQuickEntryForm";
// Reused as-is from /invoices/create, not reimplemented -- same card,
// same createInvoice/dismissVisitInvoice server actions (imported by
// InvoiceCard itself from its own directory, so those still resolve
// correctly here). Native-invoicing customers only -- see the
// nativeInvoicingClientIds comment below for why.
import InvoiceCard from "../invoices/InvoiceCard";
import { matchQuickEntryEquipment } from "@/lib/quickEntryEquipment";
import { startEarly } from "@/lib/startEarly";
import { ArrowLeftIcon, CarIcon, HouseIcon } from "@/app/components/icons";

// Fixed, curated subset of materials/equipment shown right on the crew
// card — not the full Materials & Costs list (that stays on the
// dedicated /job-costs page, along with manager-only fields like mileage
// and fuel). Looked up by name rather than hardcoded IDs, so nothing
// breaks if these get recreated with a new point-in-time row (see
// /materials' end_date rollover) — a name just has to keep matching.
const QUICK_ENTRY_MATERIALS = ["Infill", "OxyTurf"];

function addOneDay(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

type MyDayPageProps = {
  searchParams: Promise<{ date?: string }>;
};

type VisitRow = {
  jobber_visit_id: string;
  jobber_client_id: string | null;
  jobber_job_id: string | null;
  customer_name: string | null;
  job_number: string | null;
  title: string | null;
  visit_status: string | null;
  start_at: string | null;
  end_at: string | null;
  completed_at: string | null;
  on_way_sent_at: string | null;
  confirmed_at: string | null;
  jobber_invoice_id: string | null;
  invoice_dismissed_at: string | null;
  price_override: number | string | null;
};

type CustomerContact = {
  jobber_client_id: string;
  phone: string | null;
  address_line_1: string | null;
  city: string | null;
  state: string | null;
  gate_code: string | null;
  service_instructions: string | null;
  latitude: number | string | null;
  longitude: number | string | null;
  // Ryan (2026-09-17): invoice-from-the-field should only ever show for
  // a customer already bucketed onto this app's own native invoicing
  // (Stage 7 cutover, see invoices/actions.ts's createInvoice) -- anyone
  // still on Jobber's own billing keeps being invoiced there, same as
  // today, so this stays false/null for them and the Ready to Invoice
  // block below just never renders for that visit.
  native_invoicing_enabled: boolean | null;
};

type VisitCostRow = {
  jobber_visit_id: string;
  material_cost: number | string;
};

type VisitAssignmentRow = {
  jobber_visit_id: string;
  assigned_user_id: string;
};

type UserRow = {
  id: string;
  name: string;
};

type TimeLogRow = {
  id: string;
  jobber_visit_id: string;
  started_at: string;
  stopped_at: string | null;
};

type QuickEntryMaterial = {
  id: string;
  name: string;
  unit_label: string;
};

type QuickEntryEquipment = {
  id: string;
  name: string;
};

type MaterialUsageRow = {
  jobber_visit_id: string;
  material_id: string;
  quantity_used: number | string;
};

type EquipmentUsageRow = {
  jobber_visit_id: string;
  equipment_id: string;
};

function getPhoenixToday(): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year = Number(parts.find((p) => p.type === "year")?.value ?? 0);
  const month = Number(parts.find((p) => p.type === "month")?.value ?? 1);
  const day = Number(parts.find((p) => p.type === "day")?.value ?? 1);

  return new Date(Date.UTC(year, month - 1, day));
}

function formatDateInput(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addDays(date: Date, days: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

function parseDate(value: string | undefined): Date {
  if (value) {
    const parsed = new Date(`${value}T00:00:00Z`);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }

  return getPhoenixToday();
}

// "Wed, Dec 23" for the compact day picker.
function formatDateHeadingShort(date: Date): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatTime(value: string | null): string {
  if (!value) return "Unscheduled";

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unscheduled";

  return new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Phoenix",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

function statusMeta(status: string | null): { label: string; classes: string } {
  const normalized = (status ?? "").toUpperCase();

  if (normalized === "COMPLETED") {
    return { label: "Done", classes: "bg-green-100 text-green-800" };
  }
  if (normalized === "LATE") {
    return { label: "Late", classes: "bg-red-100 text-red-800" };
  }
  if (normalized === "UPCOMING") {
    return { label: "Upcoming", classes: "bg-blue-100 text-blue-800" };
  }

  return { label: status || "Unknown", classes: "bg-gray-100 text-gray-700" };
}

// Same "{Customer} - {Service}" convention used on /schedule — strip the
// leading customer segment so the card doesn't repeat the customer name
// twice.
function visitServiceLabel(title: string | null): string | null {
  const trimmed = (title ?? "").trim();
  if (!trimmed) return null;

  const separatorIndex = trimmed.indexOf(" - ");
  if (separatorIndex === -1) return trimmed;

  const service = trimmed.slice(separatorIndex + 3).trim();
  return service || trimmed;
}

type NavigateLinks = { google: string; apple: string; waze: string };

// Three separate map links instead of one — crews carry a mix of iPhone
// and Android, and everyone has their own preferred app regardless.
// Each service's own "universal link" scheme is used so it opens the
// installed app directly when there is one, falling back to that
// service's website otherwise. Coordinates are preferred when the
// customer record has them (more reliable than an address string); the
// address is the fallback for the (hopefully rare) contact missing
// lat/lng.
function navigateLinks(contact: CustomerContact | null): NavigateLinks | null {
  if (!contact) return null;

  const coords = contactLatLng(contact);
  const address = [contact.address_line_1, contact.city, contact.state]
    .filter(Boolean)
    .join(", ");

  if (!coords && !address) return null;

  if (coords) {
    const { lat, lng } = coords;
    return {
      google: `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`,
      apple: `https://maps.apple.com/?daddr=${lat},${lng}`,
      waze: `https://waze.com/ul?ll=${lat},${lng}&navigate=yes`,
    };
  }

  const encoded = encodeURIComponent(address);
  return {
    google: `https://www.google.com/maps/dir/?api=1&destination=${encoded}`,
    apple: `https://maps.apple.com/?daddr=${encoded}`,
    waze: `https://waze.com/ul?q=${encoded}&navigate=yes`,
  };
}

type LatLng = { lat: number; lng: number };

function contactLatLng(contact: CustomerContact | null): LatLng | null {
  if (!contact) return null;

  const lat = contact.latitude != null ? Number(contact.latitude) : NaN;
  const lng = contact.longitude != null ? Number(contact.longitude) : NaN;

  return Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null;
}

function formatMiles(miles: number): string {
  return `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi`;
}

export default async function MyDayPage({ searchParams }: MyDayPageProps) {
  const params = await searchParams;
  const selectedDate = parseDate(params.date);
  const dateStr = formatDateInput(selectedDate);

  const today = getPhoenixToday();
  const todayStr = formatDateInput(today);
  const isToday = dateStr === todayStr;

  const queryStart = `${dateStr}T00:00:00-07:00`;
  const queryEnd = `${dateStr}T23:59:59-07:00`;

  // Speed (2026-12-21): the quick-entry catalog doesn't depend on the day's
  // visits, so it starts now instead of after everything else.
  const quickCatalogEarly = startEarly(
    Promise.all([
      supabaseServer
        .from("materials")
        .select("id, name, unit_label")
        .in("name", QUICK_ENTRY_MATERIALS)
        .or(`end_date.is.null,end_date.gt.${dateStr}`),
      supabaseServer
        .from("equipment")
        .select("id, name")
        .or(`retired_date.is.null,retired_date.gt.${dateStr}`),
    ])
  );

  const [{ data, error }, currentUser, rolePermissions] = await Promise.all([
    supabaseServer
      .from("jobber_visits")
      .select(
        "jobber_visit_id, jobber_client_id, jobber_job_id, customer_name, job_number, title, visit_status, start_at, end_at, completed_at, on_way_sent_at, confirmed_at, jobber_invoice_id, invoice_dismissed_at, price_override"
      )
      // Exclude visits whose job was canceled/archived directly in
      // Jobber's own UI — see 051_add_job_status_to_visits.sql for why
      // that requires a stored job_status rather than a live check.
      // completed_at.not.is.null carves out an exception (see
      // schedule/page.tsx's fuller comment on this same pattern): a
      // one-off job gets legitimately archived in Jobber once it's done
      // and invoiced, which cascades onto its visit too, but a visit
      // that already happened should never disappear from a past day's
      // My Day view just because its job closed out afterward.
      .or("job_status.is.null,job_status.neq.archived,completed_at.not.is.null")
      .gte("start_at", queryStart)
      .lte("start_at", queryEnd)
      .order("start_at", { ascending: true }),
    getCurrentUser(),
    getRolePermissions(),
  ]);

  const allVisits = (data ?? []) as VisitRow[];

  // Same "job_costing" permission that gates /invoices already —
  // reused rather than invented, so whoever Ryan has already allowed to
  // invoice (per role, in Team settings) is exactly who sees the Ready
  // to Invoice block here too, no separate toggle to manage.
  const canInvoice = currentUser
    ? isPathAllowedForRole("/invoices/create", currentUser.role, rolePermissions)
    : false;

  const clientIds = Array.from(
    new Set(allVisits.map((v) => v.jobber_client_id).filter(Boolean))
  ) as string[];

  const visitIds = allVisits.map((v) => v.jobber_visit_id);

  // Roadmap item 18 (native multi-line-item jobs) -- Ryan's ask: crews
  // need to see when a job has an add-on layered on top of the regular
  // cleaning, not just a single generic service label. One fetch per
  // distinct job behind today's visits (a recurring job's visits all
  // share one), same batching pattern app/(platform)/invoices/page.tsx
  // already uses for its own suggested-line-items list.
  const jobIds = Array.from(
    new Set(allVisits.map((v) => v.jobber_job_id).filter(Boolean))
  ) as string[];

  const jobLineItemNamesById = new Map<string, string[]>();
  // Same shape InvoiceCard/createInvoice expect (see
  // invoices/create/page.tsx's own jobLineItemsMap) -- built off the
  // same fetchJobDetails call as jobLineItemNamesById above rather than
  // a second round of calls, so a job with an add-on shows up correctly
  // pre-filled if/when its visit becomes invoiceable below.
  const jobInvoiceLineItemsMap = new Map<
    string,
    { description: string; quantity: number; unitPrice: number; details: string | null }[]
  >();
  // Everything below that only needs the day's visit/client ids starts
  // together here and is awaited where it's used.
  const jobDetailsDone = startEarly(Promise.all(
    jobIds.map(async (jobId) => {
      const details = await fetchJobDetails(jobId);
      if (!details) return;

      if (details.lineItems.length > 1) {
        // Skip the first item (the base cleaning) -- only the extras
        // beyond it are worth calling out to the crew.
        jobLineItemNamesById.set(
          jobId,
          details.lineItems.slice(1).map((li) => li.name?.trim() || "Service")
        );
      }

      const invoiceItems = details.lineItems
        .filter((li) => li.unitPrice != null && li.unitPrice > 0)
        .map((li) => ({
          description: li.name?.trim() || "Service",
          quantity: 1,
          unitPrice: li.unitPrice as number,
          details: li.details,
        }));
      jobInvoiceLineItemsMap.set(jobId, invoiceItems);
    })
  ));

  const oneTimeChargesEarly = startEarly(fetchVisitOneTimeChargesForVisits(visitIds));
  const tagsEarly = startEarly(fetchTagsByClient(clientIds));
  const quickEarly = startEarly((async () => {
    const [{ data: quickMaterialsData }, { data: quickEquipmentData }] = await quickCatalogEarly;
    const quickMaterials = (quickMaterialsData ?? []) as QuickEntryMaterial[];
    const quickEquipment = matchQuickEntryEquipment(
      (quickEquipmentData ?? []) as QuickEntryEquipment[]
    );
    const quickMaterialIds = quickMaterials.map((m) => m.id);
    const quickEquipmentIds = quickEquipment.map((e) => e.id);
    const [{ data: quickUsageData }, { data: quickEquipmentUsageData }] = await Promise.all([
      quickMaterialIds.length > 0 && visitIds.length > 0
        ? supabaseServer
            .from("visit_material_usage")
            .select("jobber_visit_id, material_id, quantity_used")
            .in("jobber_visit_id", visitIds)
            .in("material_id", quickMaterialIds)
        : Promise.resolve({ data: [] as MaterialUsageRow[] }),
      quickEquipmentIds.length > 0 && visitIds.length > 0
        ? supabaseServer
            .from("visit_equipment_usage")
            .select("jobber_visit_id, equipment_id")
            .in("jobber_visit_id", visitIds)
            .in("equipment_id", quickEquipmentIds)
        : Promise.resolve({ data: [] as EquipmentUsageRow[] }),
    ]);
    return { quickMaterials, quickEquipment, quickUsageData, quickEquipmentUsageData };
  })());
  const priorEarly = startEarly(Promise.all([
    clientIds.length > 0
      ? supabaseServer
          .from("jobber_visits")
          .select("jobber_visit_id, jobber_client_id, start_at")
          .in("jobber_client_id", clientIds)
          .not("completed_at", "is", null)
          .lt("start_at", queryStart)
          .order("start_at", { ascending: false })
          .limit(Math.min(1000, clientIds.length * 15))
      : Promise.resolve({ data: [] as { jobber_visit_id: string; jobber_client_id: string; start_at: string }[] }),
    clientIds.length > 0
      ? supabaseServer
          .from("visit_notes")
          .select("jobber_visit_id, jobber_client_id, note, photo_paths, created_at")
          .in("jobber_client_id", clientIds)
          .lt("created_at", queryStart)
          .order("created_at", { ascending: false })
          .limit(Math.min(1000, clientIds.length * 20))
      : Promise.resolve({
          data: [] as {
            jobber_visit_id: string;
            jobber_client_id: string;
            note: string | null;
            photo_paths: string[] | null;
            created_at: string;
          }[],
        }),
  ]));

  const [
    { data: contactsData },
    { data: assignmentsData },
    { data: usersData },
    { data: timeLogsData },
    { data: myActiveTimer },
    { data: visitCostData },
  ] = await Promise.all([
    clientIds.length > 0
      ? supabaseServer
          .from("customers")
          .select(
            "jobber_client_id, phone, address_line_1, city, state, gate_code, service_instructions, latitude, longitude, native_invoicing_enabled"
          )
          .in("jobber_client_id", clientIds)
      : Promise.resolve({ data: [] as CustomerContact[] }),
    visitIds.length > 0
      ? supabaseServer
          .from("visit_assignments")
          .select("jobber_visit_id, assigned_user_id")
          .in("jobber_visit_id", visitIds)
      : Promise.resolve({ data: [] as VisitAssignmentRow[] }),
    supabaseServer.from("users").select("id, name"),
    visitIds.length > 0
      ? supabaseServer
          .from("visit_time_logs")
          .select("id, jobber_visit_id, started_at, stopped_at")
          .in("jobber_visit_id", visitIds)
      : Promise.resolve({ data: [] as TimeLogRow[] }),
    currentUser
      ? supabaseServer
          .from("visit_time_logs")
          .select("id, jobber_visit_id, started_at")
          .eq("user_id", currentUser.id)
          .is("stopped_at", null)
          .maybeSingle()
      : Promise.resolve({ data: null as { id: string; jobber_visit_id: string; started_at: string } | null }),
    // Direct cost, shown on a Ready to Invoice card the same way
    // /invoices/create's own InvoiceCard shows it -- same table, same
    // "Direct cost $X" badge (see InvoiceCard.tsx).
    visitIds.length > 0
      ? supabaseServer
          .from("visit_material_cost")
          .select("jobber_visit_id, material_cost")
          .in("jobber_visit_id", visitIds)
      : Promise.resolve({ data: [] as VisitCostRow[] }),
  ]);

  const contactMap = new Map<string, CustomerContact>(
    ((contactsData ?? []) as CustomerContact[]).map((c) => [c.jobber_client_id, c])
  );

  // "Last time" on each card (Ryan, 2026-12-07): the customer's most recent
  // earlier visit, and the notes/photos from the latest visit that had any,
  // so the crew sees what was going on before they arrive.
  const [{ data: priorVisitsData }, { data: priorNotesData }] = await priorEarly;

  const visitDateById = new Map<string, string>();
  const lastVisitDateByClient = new Map<string, string>();
  for (const row of priorVisitsData ?? []) {
    visitDateById.set(row.jobber_visit_id as string, row.start_at as string);
    if (!lastVisitDateByClient.has(row.jobber_client_id as string)) {
      lastVisitDateByClient.set(row.jobber_client_id as string, row.start_at as string);
    }
  }

  type LastNotes = { date: string; notes: string[]; photoUrls: string[] };
  const lastNotesByClient = new Map<string, LastNotes>();
  const lastNotesVisitByClient = new Map<string, string>();
  for (const row of priorNotesData ?? []) {
    const clientId = row.jobber_client_id as string;
    const visitId = row.jobber_visit_id as string;
    const chosenVisit = lastNotesVisitByClient.get(clientId);

    if (chosenVisit && chosenVisit !== visitId) continue;
    if (!chosenVisit) lastNotesVisitByClient.set(clientId, visitId);

    const entry = lastNotesByClient.get(clientId) ?? {
      date: visitDateById.get(visitId) ?? (row.created_at as string),
      notes: [],
      photoUrls: [],
    };
    if (row.note && (row.note as string).trim()) entry.notes.push((row.note as string).trim());
    for (const path of ((row.photo_paths as string[] | null) ?? [])) entry.photoUrls.push(visitNotePhotoUrl(path));
    lastNotesByClient.set(clientId, entry);
  }

  // One-time charges on these visits (lib/visitCharges.ts), so the Ready to
  // Invoice card fills in the same lines as the Create Invoice page and
  // automatic invoicing: the visit's own price if set, else the job's,
  // plus its one-time charges.
  const oneTimeChargesByVisit = await oneTimeChargesEarly;

  // Customer tags (migration 139): "Dog in yard", "Call before arriving".
  const tagsByClient = await tagsEarly;
  await jobDetailsDone;

  const visitCostMap = new Map<string, number>();
  for (const row of (visitCostData ?? []) as VisitCostRow[]) {
    visitCostMap.set(row.jobber_visit_id, Number(row.material_cost ?? 0));
  }

  const userNameById = new Map<string, string>(
    ((usersData ?? []) as UserRow[]).map((u) => [u.id, u.name])
  );

  const assignedNamesByVisit = new Map<string, string[]>();
  const assignedIdsByVisit = new Map<string, Set<string>>();
  for (const row of (assignmentsData ?? []) as VisitAssignmentRow[]) {
    if (!assignedIdsByVisit.has(row.jobber_visit_id)) {
      assignedIdsByVisit.set(row.jobber_visit_id, new Set());
      assignedNamesByVisit.set(row.jobber_visit_id, []);
    }

    assignedIdsByVisit.get(row.jobber_visit_id)!.add(row.assigned_user_id);

    const name = userNameById.get(row.assigned_user_id);
    if (name) {
      assignedNamesByVisit.get(row.jobber_visit_id)!.push(name);
    }
  }

  // Total logged minutes per visit, from every finished (stopped_at set)
  // time segment regardless of who logged it — running segments don't
  // count toward this total (that's what the live ticking display in
  // VisitTimer is for).
  const loggedMinutesByVisit = new Map<string, number>();
  for (const log of (timeLogsData ?? []) as TimeLogRow[]) {
    if (!log.stopped_at) continue;

    const startMs = new Date(log.started_at).getTime();
    const stopMs = new Date(log.stopped_at).getTime();
    if (Number.isNaN(startMs) || Number.isNaN(stopMs) || stopMs < startMs) continue;

    const minutes = (stopMs - startMs) / 60000;
    loggedMinutesByVisit.set(
      log.jobber_visit_id,
      (loggedMinutesByVisit.get(log.jobber_visit_id) ?? 0) + minutes
    );
  }

  // Quick job-cost entry: a fixed, curated subset of materials/equipment
  // (see QUICK_ENTRY_MATERIALS/QUICK_ENTRY_EQUIPMENT above), looked up
  // by name rather than assumed to exist — if they haven't been set up
  // yet in Materials & Costs, this section just doesn't render rather
  // than crashing or showing a blank/broken field.
  const { quickMaterials, quickEquipment, quickUsageData, quickEquipmentUsageData } =
    await quickEarly;

  const quickUsageMap = new Map<string, number>();
  for (const row of (quickUsageData ?? []) as MaterialUsageRow[]) {
    quickUsageMap.set(
      `${row.jobber_visit_id}:${row.material_id}`,
      Number(row.quantity_used ?? 0)
    );
  }

  const quickEquipmentUsageSet = new Set<string>();
  for (const row of (quickEquipmentUsageData ??
    []) as EquipmentUsageRow[]) {
    quickEquipmentUsageSet.add(`${row.jobber_visit_id}:${row.equipment_id}`);
  }

  // The current user's one active (if any) timer — global, not scoped
  // to today, since it's possible they started it on a visit that isn't
  // on today's list. See the banner below the header for that case.
  const activeTimer = myActiveTimer as {
    id: string;
    jobber_visit_id: string;
    started_at: string;
  } | null;
  const activeTimerVisitIsToday =
    activeTimer && allVisits.some((v) => v.jobber_visit_id === activeTimer.jobber_visit_id);

  let activeTimerElsewhereCustomer: string | null = null;
  if (activeTimer && !activeTimerVisitIsToday) {
    const { data: elsewhereVisit } = await supabaseServer
      .from("jobber_visits")
      .select("customer_name")
      .eq("jobber_visit_id", activeTimer.jobber_visit_id)
      .maybeSingle();
    activeTimerElsewhereCustomer = elsewhereVisit?.customer_name ?? "another visit";
  }

  // Crew (staff) only ever see stops they're personally assigned to —
  // managers/admins keep seeing everything, same split as who's allowed
  // to edit assignments on /schedule. A staff member with nothing
  // assigned still sees the "nothing on the books" empty state, just
  // worded to distinguish "nothing assigned to you" from "nothing
  // scheduled at all" (see totalScheduledCount below).
  const isCrewOnly = currentUser?.role === "staff";
  const totalScheduledCount = allVisits.length;

  const visits =
    isCrewOnly && currentUser
      ? allVisits.filter((v) =>
          assignedIdsByVisit.get(v.jobber_visit_id)?.has(currentUser.id)
        )
      : allVisits;

  const doneCount = visits.filter(
    (v) => (v.visit_status ?? "").toUpperCase() === "COMPLETED"
  ).length;

  // Real driving distance/time between each consecutive stop, via
  // Google's Routes API (lib/googleRoutes.ts) when GOOGLE_ROUTES_API_KEY
  // is configured. Falls back to the straight-line haversineMiles()
  // estimate (lib/geoDistance.ts) only when a real routing call isn't
  // available (no key) or fails (network error, Google API error).
  //
  // Ryan (2026-10-22, Audra Hill): a customer can have real coordinates
  // once Google Address Validation runs (see updateCustomerPrimaryAddress
  // in customers/[id]/actions.ts) but won't if
  // GOOGLE_ADDRESS_VALIDATION_API_KEY isn't configured -- so a stop with
  // no lat/lng on file still gets routed via a plain address-string
  // waypoint (computeRouteLegs geocodes that server-side, same as it
  // already does for HOME_BASE_ADDRESS below) rather than silently
  // dropping out of the day's route entirely.
  //
  // Ryan (2026-11-02): that address fallback originally joined the SAME
  // batched run (and the same single Google request) as any coordinate
  // stops next to it -- cheaper (one request covers many stops), but it
  // meant one ungeocodable/ambiguous address anywhere in the chain could
  // fail the whole combined request and silently straight-line the
  // ENTIRE day, including legs between two stops that both had perfectly
  // good coordinates. coordRuns below now only ever groups consecutive
  // REAL-COORDINATE stops (restoring the original, pre-Audra-Hill
  // grouping) so that failure mode can't happen; every leg touching an
  // address-only waypoint is instead computed with its own isolated
  // 2-stop request further down (individualLegIndexes), so a bad address
  // can only ever cost its own one or two adjacent legs.
  const visitWaypoints: (RouteWaypoint | null)[] = visits.map((visit) => {
    const contact = visit.jobber_client_id
      ? contactMap.get(visit.jobber_client_id) ?? null
      : null;

    const coords = contactLatLng(contact);
    if (coords) return coords;

    const address = contact
      ? [contact.address_line_1, contact.city, contact.state]
          .filter(Boolean)
          .join(", ")
      : "";

    return address ? { address } : null;
  });

  function isLatLng(waypoint: RouteWaypoint): waypoint is LatLng {
    return "lat" in waypoint;
  }

  let runStart: number | null = null;
  const coordRuns: { start: number; end: number }[] = [];

  for (let i = 0; i < visitWaypoints.length; i++) {
    const waypoint = visitWaypoints[i];

    if (waypoint && isLatLng(waypoint)) {
      if (runStart === null) runStart = i;
    } else if (runStart !== null) {
      coordRuns.push({ start: runStart, end: i - 1 });
      runStart = null;
    }
  }
  if (runStart !== null) {
    coordRuns.push({ start: runStart, end: visitWaypoints.length - 1 });
  }

  // Every leg the batched coordRuns above DON'T cover but that still has
  // a waypoint on both ends (i.e. at least one side is an address-only
  // stop) -- each gets its own isolated 2-stop Google call below, same
  // "no straight-line fallback, just leave it blank on failure" pattern
  // as the home-base commute legs, since haversineMiles needs two real
  // coordinates and an address string doesn't give it one.
  const coveredByRun = new Set<number>();
  for (const run of coordRuns) {
    for (let i = run.start; i < run.end; i++) {
      coveredByRun.add(i);
    }
  }

  const individualLegIndexes: number[] = [];
  for (let i = 0; i < visitWaypoints.length - 1; i++) {
    if (visitWaypoints[i] && visitWaypoints[i + 1] && !coveredByRun.has(i)) {
      individualLegIndexes.push(i);
    }
  }

  // First/last stop that actually has a waypoint — the crew's
  // real starting and ending point for the day's drive time, whatever
  // position they happen to be at in the (possibly gapped) list.
  const firstCoordIndex = visitWaypoints.findIndex(
    (waypoint) => waypoint !== null
  );
  let lastCoordIndex = -1;
  for (let i = visitWaypoints.length - 1; i >= 0; i--) {
    if (visitWaypoints[i]) {
      lastCoordIndex = i;
      break;
    }
  }

  const [runResults, startingLeg, endingLeg, individualLegResults] =
    await Promise.all([
      Promise.all(
        coordRuns
          .filter((run) => run.end > run.start)
          .map(async (run) => {
            const runWaypoints = visitWaypoints
              .slice(run.start, run.end + 1)
              .map((waypoint) => waypoint as RouteWaypoint);

            const legs = await computeRouteLegs(runWaypoints);

            return { run, runWaypoints, legs };
          })
      ),
      // Home -> first stop. No straight-line fallback here (unlike the
      // inter-stop legs above) since the home base is only ever given as
      // an address string, not coordinates — if Google's call fails, this
      // leg just isn't shown rather than guessing at a distance.
      firstCoordIndex !== -1
        ? computeRouteLegs([
            { address: HOME_BASE_ADDRESS },
            visitWaypoints[firstCoordIndex] as RouteWaypoint,
          ])
        : Promise.resolve(null),
      // Last stop -> home.
      lastCoordIndex !== -1
        ? computeRouteLegs([
            visitWaypoints[lastCoordIndex] as RouteWaypoint,
            { address: HOME_BASE_ADDRESS },
          ])
        : Promise.resolve(null),
      // Legs touching an address-only stop (individualLegIndexes above)
      // -- one isolated 2-stop request each, so a single bad address
      // can't take the rest of the day's distances down with it.
      Promise.all(
        individualLegIndexes.map(async (i) => {
          const legs = await computeRouteLegs([
            visitWaypoints[i] as RouteWaypoint,
            visitWaypoints[i + 1] as RouteWaypoint,
          ]);

          return { index: i, leg: legs ? legs[0] : null };
        })
      ),
    ]);

  const startingDriveMiles = startingLeg ? startingLeg[0].distanceMiles : null;
  const startingDriveMinutes = startingLeg
    ? startingLeg[0].durationMinutes
    : null;
  const endingDriveMiles = endingLeg ? endingLeg[0].distanceMiles : null;
  const endingDriveMinutes = endingLeg ? endingLeg[0].durationMinutes : null;

  const distanceToNext: (number | null)[] = new Array(visits.length).fill(
    null
  );
  const durationToNext: (number | null)[] = new Array(visits.length).fill(
    null
  );

  for (const { run, runWaypoints, legs } of runResults) {
    for (let i = run.start; i < run.end; i++) {
      const localIndex = i - run.start;

      if (legs) {
        distanceToNext[i] = legs[localIndex].distanceMiles;
        durationToNext[i] = legs[localIndex].durationMinutes;
      } else {
        // No real route available for this run -- fall back to the
        // straight-line estimate. Both ends are guaranteed real
        // coordinates here (coordRuns above only ever groups LatLng
        // waypoints), so this is always safe.
        const from = runWaypoints[localIndex] as LatLng;
        const to = runWaypoints[localIndex + 1] as LatLng;

        distanceToNext[i] = haversineMiles(from.lat, from.lng, to.lat, to.lng);
        durationToNext[i] = null;
      }
    }
  }

  // Legs touching an address-only stop -- no straight-line fallback
  // possible (that needs two numeric coordinates), so a failed call
  // just leaves this one leg blank rather than guessing, same as the
  // home commute legs.
  for (const { index, leg } of individualLegResults) {
    if (leg) {
      distanceToNext[index] = leg.distanceMiles;
      durationToNext[index] = leg.durationMinutes;
    }
  }


  let totalMiles = distanceToNext.reduce(
    (sum: number, miles) => sum + (miles ?? 0),
    0
  );
  let hasAnyDistance = distanceToNext.some((miles) => miles != null);
  let totalMinutes = durationToNext.reduce(
    (sum: number, minutes) => sum + (minutes ?? 0),
    0
  );
  let hasAnyDuration = durationToNext.some((minutes) => minutes != null);

  // Fold the home commute legs into the day's total — they only ever
  // exist as a matched (real distance + real duration) pair, since
  // there's no straight-line fallback for them, so adding them never
  // disturbs the "is everything real" check below.
  if (startingDriveMiles != null) {
    totalMiles += startingDriveMiles;
    hasAnyDistance = true;
  }
  if (startingDriveMinutes != null) {
    totalMinutes += startingDriveMinutes;
    hasAnyDuration = true;
  }
  if (endingDriveMiles != null) {
    totalMiles += endingDriveMiles;
    hasAnyDistance = true;
  }
  if (endingDriveMinutes != null) {
    totalMinutes += endingDriveMinutes;
    hasAnyDuration = true;
  }

  // True only when every leg that has a distance also has a real
  // duration — i.e. nothing fell back to the straight-line estimate.
  // Computed after folding in the commute legs above, since those alone
  // can flip hasAnyDistance to true on a single-stop day.
  const allDistancesAreReal =
    hasAnyDistance &&
    distanceToNext.every(
      (miles, i) => miles == null || durationToNext[i] != null
    );

  const prevHref = `/my-day?date=${formatDateInput(addDays(selectedDate, -1))}`;
  const nextHref = `/my-day?date=${formatDateInput(addDays(selectedDate, 1))}`;
  const todayHref = `/my-day?date=${todayStr}`;

  return (
    <main className="min-h-screen bg-[#f5f4ef] px-4 py-5 text-[#174734] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-xl">
        <p className="text-xs font-semibold uppercase tracking-[0.12em] text-[#9c7a20]">
          Daily Work
        </p>

        <h1 className="mt-1 text-2xl font-bold sm:text-3xl">My Day</h1>
        <MyDayOfflineNotice loadedAt={new Date().toISOString()} />
        <Link
          href={`/my-day/load-out?date=${encodeURIComponent(addOneDay(dateStr))}`}
          className="mt-2 inline-block text-xs font-bold text-[#9c7a20] underline"
        >
          Load-out list for the next day
        </Link>
        {isCrewOnly && (
          <p className="text-xs font-semibold text-[#9c7a20]">
            Showing your assigned stops
          </p>
        )}

        {/* Look-and-feel pass (2026-12-21): one compact row so the date
            doesn't get squeezed on a phone. */}
        <div className="mt-3 flex items-center gap-2 rounded-2xl border border-[#ece8dc] bg-white p-1.5 shadow-sm">
          <Link
            href={prevHref}
            aria-label="Previous day"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#174734] transition hover:bg-[#f5f4ef]"
          >
            <ArrowLeftIcon size={20} />
          </Link>

          <p className="min-w-0 flex-1 truncate text-center font-bold">
            {formatDateHeadingShort(selectedDate)}
          </p>

          {!isToday && (
            <Link
              href={todayHref}
              className="shrink-0 rounded-lg bg-[#eef4ee] px-2.5 py-1.5 text-xs font-bold text-[#174734] transition hover:bg-[#dfeadf]"
            >
              Today
            </Link>
          )}

          <Link
            href={nextHref}
            aria-label="Next day"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-[#174734] transition hover:bg-[#f5f4ef]"
          >
            <ArrowLeftIcon size={20} className="rotate-180" />
          </Link>
        </div>

        <p className="mt-3 text-sm text-[#6b705c]">
          {visits.length === 0
            ? "No stops scheduled."
            : `${visits.length} stop${visits.length === 1 ? "" : "s"} · ${doneCount} done`}
          {hasAnyDistance && (
            <span>
              {" "}
              · ~{formatMiles(totalMiles)}
              {hasAnyDuration
                ? ` · ~${Math.round(totalMinutes)} min drive time`
                : ""}{" "}
              today
              {allDistancesAreReal
                ? ""
                : hasAnyDuration
                  ? " (partly estimated)"
                  : " (straight-line)"}
            </span>
          )}
        </p>

        {activeTimerElsewhereCustomer && (
          <p className="mt-2 rounded-xl border border-[#d4af37] bg-[#fdf8ea] px-3 py-2 text-xs font-semibold text-[#9c7a20]">
            ⏱ Timer still running for {activeTimerElsewhereCustomer} on
            another day — stop it there before starting a new one.
          </p>
        )}

        {error ? (
          <section className="mt-5 rounded-2xl border border-red-200 bg-white p-5 shadow">
            <p className="font-bold text-red-700">Stops could not be loaded</p>
            <p className="mt-1 text-sm text-red-600">{error.message}</p>
          </section>
        ) : visits.length === 0 ? (
          <section className="mt-5 rounded-2xl bg-white p-5 shadow">
            <p className="text-sm text-[#6b705c]">
              {isCrewOnly && totalScheduledCount > 0
                ? "Nothing assigned to you today — check with a manager if that doesn't look right."
                : "Nothing on the books for this day."}
            </p>
          </section>
        ) : (
          <div className="mt-4 space-y-3">
            {startingDriveMiles != null && (
              <p className="text-center text-xs font-semibold text-[#9c7a20]">
                <HouseIcon size={13} className="mr-1 inline -translate-y-px" />Drive from home: ~{formatMiles(startingDriveMiles)}
                {startingDriveMinutes != null
                  ? ` · ~${Math.round(startingDriveMinutes)} min`
                  : ""}
              </p>
            )}

            {visits.map((visit, index) => {
              const contact = visit.jobber_client_id
                ? contactMap.get(visit.jobber_client_id) ?? null
                : null;
              // Ready to Invoice only shows for a completed visit that
              // hasn't already been billed or waved off, and only for a
              // customer this app actually invoices natively -- someone
              // still on Jobber's own billing gets invoiced there, same
              // as always, so this stays hidden for them rather than
              // risking a duplicate or a Jobber-side invoice this app
              // can't actually create.
              const readyToInvoice =
                canInvoice &&
                (visit.visit_status ?? "").toUpperCase() === "COMPLETED" &&
                !visit.jobber_invoice_id &&
                !visit.invoice_dismissed_at &&
                Boolean(contact?.native_invoicing_enabled);
              const badge = statusMeta(visit.visit_status);
              const service = visitServiceLabel(visit.title);
              const addOnNames = visit.jobber_job_id
                ? jobLineItemNamesById.get(visit.jobber_job_id)
                : undefined;
              const address = contact
                ? [contact.address_line_1, contact.city, contact.state]
                    .filter(Boolean)
                    .join(", ")
                : null;
              const navLinks = navigateLinks(contact);
              const milesToNext = distanceToNext[index];
              const minutesToNext = durationToNext[index];
              const assignedNames = assignedNamesByVisit.get(visit.jobber_visit_id) ?? [];
              // Crew already know they're on it (that's why it's on their
              // list) — the useful bit is who ELSE is coming. Managers/
              // admins see everyone regardless, so show the full list.
              const crewNote = isCrewOnly
                ? assignedNames.filter((name) => name !== currentUser?.name)
                : assignedNames;
              const isThisVisitActive =
                activeTimer?.jobber_visit_id === visit.jobber_visit_id;

              const quickEntryDefaultQuantities: Record<string, number> = {};
              for (const material of quickMaterials) {
                const saved = quickUsageMap.get(
                  `${visit.jobber_visit_id}:${material.id}`
                );
                if (saved) quickEntryDefaultQuantities[material.id] = saved;
              }

              const quickEntryCheckedEquipmentIds = quickEquipment
                .filter((equipment) =>
                  quickEquipmentUsageSet.has(
                    `${visit.jobber_visit_id}:${equipment.id}`
                  )
                )
                .map((equipment) => equipment.id);

              return (
                <Fragment key={visit.jobber_visit_id}>
                  <details className="group rounded-2xl bg-white p-4 shadow">
                  <summary className="flex cursor-pointer list-none items-start justify-between gap-3 [&::-webkit-details-marker]:hidden">
                    <div className="min-w-0">
                      <p className="text-lg font-bold">
                        {formatTime(visit.start_at)}
                        {visit.end_at && (
                          <span className="text-sm font-semibold text-[#6b705c]">
                            {" "}
                            – {formatTime(visit.end_at)}
                          </span>
                        )}
                      </p>
                      <p className="mt-0.5 font-semibold">
                        {visit.jobber_client_id && !isCrewOnly ? (
                          <Link
                            href={`/customers/${encodeURIComponent(
                              visit.jobber_client_id
                            )}`}
                            className="hover:underline"
                          >
                            {visit.customer_name || "Unnamed Customer"}
                          </Link>
                        ) : (
                          visit.customer_name || "Unnamed Customer"
                        )}
                      </p>
                      {service && (
                        <p className="text-sm font-bold text-[#174734]">{service}</p>
                      )}
                      {visit.jobber_client_id && (tagsByClient.get(visit.jobber_client_id) ?? []).length > 0 && (
                        <div className="mt-1 flex flex-wrap gap-1">
                          {(tagsByClient.get(visit.jobber_client_id) ?? []).map((tag) => (
                            <span key={tag} className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${tagClass(tag)}`}>
                              {tag}
                            </span>
                          ))}
                        </div>
                      )}
                      {addOnNames && addOnNames.length > 0 && (
                        <p className="mt-0.5 text-xs font-semibold text-[#9c7a20]">
                          + {addOnNames.join(" + ")}
                        </p>
                      )}
                      {crewNote.length > 0 && (
                        <p className="mt-1 text-xs font-semibold text-[#9c7a20]">
                          {isCrewOnly ? "With " : "Assigned: "}
                          {crewNote.join(", ")}
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-2">
                      <span
                        className={`rounded-full px-2 py-1 text-[10px] font-bold ${badge.classes}`}
                      >
                        {badge.label}
                      </span>
                      {visit.confirmed_at && (
                        <span className="rounded-full bg-green-100 px-2 py-1 text-[10px] font-bold text-green-800">
                          ✓ Confirmed
                        </span>
                      )}
                      <span
                        aria-hidden="true"
                        className="text-[#9c7a20] transition-transform duration-200 group-open:rotate-180"
                      >
                        ▾
                      </span>
                    </div>
                  </summary>

                  <div className="mt-3">
                  {address && (
                    <p className="mt-3 text-sm text-[#6b705c]">{address}</p>
                  )}

                  {contact?.gate_code && (
                    <div className="mt-3 rounded-lg border border-[#d4af37] bg-[#fdf8ea] px-3 py-2">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-[#9c7a20]">
                        Gate Code
                      </p>
                      <p className="text-sm font-bold">{contact.gate_code}</p>
                    </div>
                  )}

                  {contact?.service_instructions && (
                    <div className="mt-3 rounded-lg bg-[#f7f6f1] px-3 py-2">
                      <p className="text-[10px] font-bold uppercase tracking-wide text-[#6b705c]">
                        Instructions
                      </p>
                      <p className="text-sm">{contact.service_instructions}</p>
                    </div>
                  )}

                  {visit.jobber_client_id &&
                    (lastVisitDateByClient.has(visit.jobber_client_id) ||
                      lastNotesByClient.has(visit.jobber_client_id)) &&
                    (() => {
                      const lastDate = lastVisitDateByClient.get(visit.jobber_client_id);
                      const lastNotes = lastNotesByClient.get(visit.jobber_client_id);
                      const shortDate = (iso: string) =>
                        new Intl.DateTimeFormat("en-US", {
                          timeZone: "America/Phoenix",
                          month: "short",
                          day: "numeric",
                        }).format(new Date(iso));

                      return (
                        <div className="mt-3 rounded-lg bg-[#eef4ee] px-3 py-2">
                          <p className="text-[10px] font-bold uppercase tracking-wide text-[#174734]">
                            Last time{lastDate ? ` · ${shortDate(lastDate)}` : ""}
                          </p>
                          {lastNotes ? (
                            <>
                              {lastDate && shortDate(lastNotes.date) !== shortDate(lastDate) && (
                                <p className="text-[11px] text-[#6b705c]">
                                  No notes that visit. Latest notes are from {shortDate(lastNotes.date)}:
                                </p>
                              )}
                              {lastNotes.notes.map((note, index) => (
                                <p key={index} className="mt-0.5 whitespace-pre-wrap text-sm">
                                  {note}
                                </p>
                              ))}
                              {lastNotes.photoUrls.length > 0 && (
                                <div className="mt-1.5 flex gap-1.5 overflow-x-auto">
                                  {lastNotes.photoUrls.slice(0, 6).map((url) => (
                                    <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="shrink-0">
                                      {/* eslint-disable-next-line @next/next/no-img-element */}
                                      <img
                                        src={url}
                                        alt="Photo from an earlier visit"
                                        loading="lazy"
                                        className="h-16 w-16 rounded-md object-cover"
                                      />
                                    </a>
                                  ))}
                                </div>
                              )}
                            </>
                          ) : (
                            <p className="text-sm text-[#6b705c]">No notes or photos from earlier visits.</p>
                          )}
                        </div>
                      );
                    })()}

                  {navLinks && (
                    <div className="mt-4 grid grid-cols-3 gap-2">
                      <a
                        href={navLinks.google}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-xl border border-[#174734] px-2 py-2.5 text-center text-xs font-bold transition hover:bg-[#f7f6f1]"
                      >
                        Google
                      </a>
                      <a
                        href={navLinks.apple}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-xl border border-[#174734] px-2 py-2.5 text-center text-xs font-bold transition hover:bg-[#f7f6f1]"
                      >
                        Apple
                      </a>
                      <a
                        href={navLinks.waze}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="rounded-xl border border-[#174734] px-2 py-2.5 text-center text-xs font-bold transition hover:bg-[#f7f6f1]"
                      >
                        Waze
                      </a>
                    </div>
                  )}

                  {contact?.phone && (
                    <div className="mt-2 flex gap-2">
                      {visit.jobber_client_id ? (
                        <>
                          {/* Opens the CRM thread so the text goes out
                              from the business number (Twilio), not the
                              phone's own Messages app. */}
                          <a
                            href={`/messages/${encodeURIComponent(visit.jobber_client_id)}`}
                            className="flex-1 rounded-xl bg-[#174734] px-4 py-2.5 text-center text-sm font-bold text-white transition hover:bg-[#226246]"
                          >
                            Message
                          </a>
                          <CallButton jobberClientId={visit.jobber_client_id} />
                        </>
                      ) : (
                        <a
                          href={`tel:${contact.phone}`}
                          className="flex-1 rounded-xl border border-[#174734] px-4 py-2.5 text-center text-sm font-bold transition hover:bg-[#f7f6f1]"
                        >
                          Call
                        </a>
                      )}
                    </div>
                  )}

                  {contact?.phone && visit.jobber_client_id && (
                    <OnWayButton
                      visitId={visit.jobber_visit_id}
                      jobberClientId={visit.jobber_client_id}
                      customerName={visit.customer_name}
                      initialSentAt={visit.on_way_sent_at}
                    />
                  )}

                  {(quickMaterials.length > 0 || quickEquipment.length > 0) && (
                    <JobCostQuickEntryForm
                      visitId={visit.jobber_visit_id}
                      customerName={visit.customer_name}
                      materials={quickMaterials}
                      equipment={quickEquipment}
                      defaultQuantities={quickEntryDefaultQuantities}
                      defaultCheckedEquipmentIds={quickEntryCheckedEquipmentIds}
                    />
                  )}

                  {visit.jobber_client_id && (
                    <details className="mt-3 rounded-xl border border-[#174734]/15 bg-[#f7f6f1] p-3">
                      <summary className="cursor-pointer list-none text-xs font-bold uppercase tracking-wide text-[#174734]/70">
                        Note / Photo
                      </summary>

                      <VisitNoteForm
                        visitId={visit.jobber_visit_id}
                        clientId={visit.jobber_client_id}
                        customerName={visit.customer_name}
                      />
                    </details>
                  )}

                  {(visit.visit_status ?? "").toUpperCase() !== "COMPLETED" && (
                    <VisitTimer
                      visitId={visit.jobber_visit_id}
                      customerName={visit.customer_name}
                      activeTimeLogId={isThisVisitActive ? activeTimer!.id : null}
                      activeStartedAt={isThisVisitActive ? activeTimer!.started_at : null}
                      loggedMinutes={loggedMinutesByVisit.get(visit.jobber_visit_id) ?? 0}
                    />
                  )}

                  {(visit.visit_status ?? "").toUpperCase() !== "COMPLETED" && (
                    <CompleteVisitButton
                      visitId={visit.jobber_visit_id}
                      customerName={visit.customer_name}
                    />
                  )}

                  {readyToInvoice && (
                    <div className="mt-3">
                      <p className="mb-1 text-[10px] font-bold uppercase tracking-wide text-[#9c7a20]">
                        Ready to Invoice
                      </p>
                      <InvoiceCard
                        visit={{
                          jobber_visit_id: visit.jobber_visit_id,
                          jobber_client_id: visit.jobber_client_id,
                          customer_name: visit.customer_name,
                          job_number: visit.job_number,
                          title: visit.title,
                          start_at: visit.start_at,
                          completed_at: visit.completed_at,
                        }}
                        directCost={visitCostMap.get(visit.jobber_visit_id) ?? 0}
                        suggestedLineItems={[
                          ...(visit.price_override != null && Number.isFinite(Number(visit.price_override))
                            ? [
                                {
                                  description: visitServiceLabel(visit.title) || "Service",
                                  quantity: 1,
                                  unitPrice: Number(visit.price_override),
                                  details: null,
                                },
                              ]
                            : visit.jobber_job_id
                              ? jobInvoiceLineItemsMap.get(visit.jobber_job_id) ?? []
                              : []),
                          ...(oneTimeChargesByVisit.get(visit.jobber_visit_id) ?? []).map((charge) => ({
                            description: charge.name,
                            quantity: 1,
                            unitPrice: charge.unitPrice,
                            details: null,
                          })),
                        ]}
                      />
                    </div>
                  )}
                  </div>
                  </details>

                  {milesToNext != null && (
                    <p className="py-1 text-center text-xs font-semibold text-[#9c7a20]">
                      <CarIcon size={13} className="mr-1 inline -translate-y-px" />~{formatMiles(milesToNext)}
                      {minutesToNext != null
                        ? ` · ~${Math.round(minutesToNext)} min`
                        : ""}{" "}
                      to next stop
                      {minutesToNext == null ? " (straight-line)" : ""}
                    </p>
                  )}
                </Fragment>
              );
            })}

            {endingDriveMiles != null && (
              <p className="text-center text-xs font-semibold text-[#9c7a20]">
                <HouseIcon size={13} className="mr-1 inline -translate-y-px" />Drive home: ~{formatMiles(endingDriveMiles)}
                {endingDriveMinutes != null
                  ? ` · ~${Math.round(endingDriveMinutes)} min`
                  : ""}
              </p>
            )}
          </div>
        )}

        {/* /schedule is behind general_access now, which staff don't
            have by default (see lib/permissionRules.ts) — pointing them
            at a link they can't use isn't useful, and just bounces them
            back to /my-day. */}
        {!isCrewOnly && (
          <Link
            href="/schedule"
            className="mt-6 block text-center text-sm font-semibold text-[#9c7a20] hover:underline"
          >
            View full schedule →
          </Link>
        )}
      </div>
    </main>
  );
}
