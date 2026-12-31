export const dynamic = "force-dynamic";
export const revalidate = 0;

// "My Info": the customer's own email and phone, how we contact them, extra contacts (a spouse,
// a property manager) and their service address (read-only; changing where
// we service goes through us).
import Link from "@/app/components/Link";
import { redirect } from "next/navigation";
import { getCurrentPortalUser } from "@/lib/currentPortalUser";
import { loadNotificationPrefs, prefsFor } from "@/lib/notificationPrefs";
import { REMINDER_CHANNELS } from "@/lib/notificationPrefsLogic";
import { getPortalAccount, listContactsForCustomer } from "@/lib/portalAccount";
import { CONTACT_ERROR_TEXT, CONTACT_OK_TEXT } from "@/lib/portalContactLogic";
import { PortalShell } from "../PortalShell";
import { addExtraContact, removeExtraContact, saveNotificationPrefs, savePrimaryContact } from "./actions";

const INPUT =
  "mt-1 block w-full rounded-xl border border-[#d8d3c6] bg-white px-4 py-3 text-[#174734] outline-none focus:border-[#d4af37] focus:ring-2 focus:ring-[#d4af37]/20";
const LABEL = "text-sm font-semibold text-[#6b705c]";

export default async function PortalAccountPage({
  searchParams,
}: {
  searchParams: Promise<{ result?: string; prefs?: string }>;
}) {
  const customer = await getCurrentPortalUser();

  if (!customer) {
    redirect("/portal/login");
  }

  const { result, prefs: prefsResult } = await searchParams;
  const [account, contacts, prefsById] = await Promise.all([
    getPortalAccount(customer.jobberClientId),
    listContactsForCustomer(customer.jobberClientId),
    loadNotificationPrefs([customer.jobberClientId]),
  ]);
  const prefs = prefsFor(prefsById, customer.jobberClientId);

  const okText = result ? CONTACT_OK_TEXT[result] : undefined;
  const errorText = result && !okText ? CONTACT_ERROR_TEXT[result] : undefined;

  return (
    <PortalShell activeHref="/portal/account" customerName={customer.name}>
      {okText && (
        <p className="mb-4 rounded-xl bg-green-50 p-4 text-sm font-semibold text-green-800">{okText}</p>
      )}
      {errorText && (
        <p className="mb-4 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">{errorText}</p>
      )}

      <section className="rounded-3xl bg-white p-6 shadow">
        <h2 className="text-lg font-bold">Your contact info</h2>
        <p className="mt-1 text-sm text-[#6b705c]">
          This is where we send reminders, invoices and receipts, and where your sign-in links go.
        </p>

        <form action={savePrimaryContact} className="mt-5 space-y-4">
          <div>
            <label htmlFor="email" className={LABEL}>
              Email address
            </label>
            <input id="email" name="email" type="email" defaultValue={account.email ?? ""} className={INPUT} />
          </div>
          <div>
            <label htmlFor="phone" className={LABEL}>
              Mobile phone
            </label>
            <input id="phone" name="phone" type="tel" defaultValue={account.phone ?? ""} className={INPUT} />
          </div>
          <button
            type="submit"
            className="rounded-xl bg-[#174734] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#226246]"
          >
            Save changes
          </button>
        </form>
      </section>

      <section className="mt-6 rounded-3xl bg-white p-6 shadow">
        <h2 className="text-lg font-bold">Other contacts</h2>
        <p className="mt-1 text-sm text-[#6b705c]">
          Add someone else we can reach, like a spouse or a property manager. Tick the box if they
          should also get your reminders and invoices.
        </p>

        {contacts.length > 0 && (
          <ul className="mt-4 space-y-3">
            {contacts.map((contact) => (
              <li
                key={contact.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#e7e2d5] p-4"
              >
                <div className="text-sm">
                  <p className="font-bold">
                    {contact.contactName || "Contact"}
                    {contact.label ? ` (${contact.label})` : ""}
                  </p>
                  <p className="text-[#6b705c]">
                    {[contact.phone, contact.email].filter(Boolean).join(" · ")}
                  </p>
                  <p className="text-xs text-[#6b705c]">
                    {contact.receivesNotifications
                      ? "Also gets reminders and invoices"
                      : "Not sent reminders or invoices"}
                  </p>
                </div>
                <form action={removeExtraContact}>
                  <input type="hidden" name="contact_id" value={contact.id} />
                  <button
                    type="submit"
                    className="rounded-xl border border-[#d8d3c6] bg-white px-4 py-2 text-sm font-bold text-[#6b705c] transition hover:border-red-300"
                  >
                    Remove
                  </button>
                </form>
              </li>
            ))}
          </ul>
        )}

        <form action={addExtraContact} className="mt-5 space-y-4 rounded-2xl bg-[#f7f6f1] p-4">
          <p className="text-sm font-bold">Add a contact</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="c-name" className={LABEL}>
                Name
              </label>
              <input id="c-name" name="name" type="text" className={INPUT} />
            </div>
            <div>
              <label htmlFor="c-label" className={LABEL}>
                Who they are (optional)
              </label>
              <input id="c-label" name="label" type="text" placeholder="Spouse, property manager..." className={INPUT} />
            </div>
            <div>
              <label htmlFor="c-phone" className={LABEL}>
                Phone
              </label>
              <input id="c-phone" name="phone" type="tel" className={INPUT} />
            </div>
            <div>
              <label htmlFor="c-email" className={LABEL}>
                Email
              </label>
              <input id="c-email" name="email" type="email" className={INPUT} />
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="receives_notifications" className="h-4 w-4" />
            Also send them my reminders and invoices
          </label>
          <button
            type="submit"
            className="rounded-xl bg-[#174734] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#226246]"
          >
            Add contact
          </button>
        </form>
      </section>

      <section className="mt-6 rounded-3xl bg-white p-6 shadow">
        <h2 className="text-lg font-bold">Service address</h2>
        <p className="mt-2 text-sm">{account.address ?? "No address on file."}</p>
        <p className="mt-2 text-sm text-[#6b705c]">
          Moved, or need us at a different address?{" "}
          <Link href="/portal/messages" className="font-semibold text-[#9c7a20] hover:underline">
            Send us a message
          </Link>{" "}
          and we&apos;ll update it.
        </p>
      </section>

      <section id="notifications" className="mt-6 rounded-3xl bg-white p-6 shadow">
        <h2 className="text-lg font-bold">Notifications</h2>
        <p className="mt-1 text-sm text-[#6b705c]">Choose how and when we contact you.</p>

        {prefsResult === "saved" && (
          <p className="mt-4 rounded-xl bg-green-50 p-4 text-sm font-semibold text-green-800">
            Your preferences are saved.
          </p>
        )}
        {prefsResult === "error" && (
          <p className="mt-4 rounded-xl bg-red-50 p-4 text-sm font-semibold text-red-700">
            Something went wrong saving that. Please try again.
          </p>
        )}

        <form action={saveNotificationPrefs} className="mt-6 space-y-6">
          <fieldset>
            <legend className="text-sm font-bold">Visit reminders</legend>
            <div className="mt-2 space-y-2">
              {REMINDER_CHANNELS.map((option) => (
                <label
                  key={option.value}
                  className="flex cursor-pointer items-start gap-3 rounded-2xl border border-[#e7e2d5] p-4 text-sm"
                >
                  <input
                    type="radio"
                    name="reminder_channel"
                    value={option.value}
                    defaultChecked={prefs.reminderChannel === option.value}
                    className="mt-0.5 h-4 w-4"
                  />
                  <span>
                    <span className="font-bold">{option.label}</span>
                    <br />
                    <span className="text-[#6b705c]">{option.hint}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <fieldset className="space-y-3">
            <legend className="text-sm font-bold">Other messages</legend>
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                name="review_requests"
                defaultChecked={prefs.reviewRequestsEnabled}
                className="mt-0.5 h-4 w-4"
              />
              <span>
                Ask me for a review after a visit
              </span>
            </label>
            <label className="flex items-start gap-3 text-sm">
              <input
                type="checkbox"
                name="promotions"
                defaultChecked={prefs.promotionsEnabled}
                className="mt-0.5 h-4 w-4"
              />
              <span>Send me seasonal offers and promotions</span>
            </label>
          </fieldset>

          <p className="rounded-2xl bg-[#f7f6f1] p-4 text-sm text-[#6b705c]">
            Invoices, payment receipts and autopay notices are always sent so you never miss a bill.
            If something looks wrong, send us a message and we&apos;ll help.
          </p>

          <button
            type="submit"
            className="rounded-xl bg-[#174734] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#226246]"
          >
            Save preferences
          </button>
        </form>
      </section>
    </PortalShell>
  );
}
