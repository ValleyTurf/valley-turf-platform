# Valley Turf Revival OS — Roadmap

Living list of where this platform is headed. Updated as we go — ask
Claude to add to it, re-prioritize it, or check something off.

**Standing constraint — never re-suggest these:** Ryan has explicitly
ruled out (1) same-day/multi-stop route optimization, (2) stock/inventory
level alerts, (3) customer self-service features (e.g. self-serve
reschedule), and (4) proactive weather-day/schedule-disruption alerts to
customers. Do not propose or build any of these four, in this doc or
elsewhere, even if they'd otherwise seem like a natural fit.

## Where things stand with Jobber today

Good news on the "don't lose anything" front: almost everything Jobber
knows is already mirrored into this app's own database every day
(customers, jobs, visits, invoices, payments, payouts, job notes, labor
hours) via the `sync-*` routes, plus instantly for anything edited
inside Jobber itself via its live webhooks (client/job/visit/invoice
create, update, delete). So today, if Jobber access disappeared
tomorrow, the *historical record* wouldn't be lost — it's already
sitting in this app's database.

What's *not* true yet: this app isn't the sole source of truth. New
customers, jobs, and quotes created **inside this app** already save
natively (no Jobber round-trip) — that's been true for a while. But
existing customers/jobs that originated in Jobber are still marked as
Jobber-sourced, and Jobber's own webhooks/daily syncs can still
overwrite fields on those records if something is edited directly in
Jobber. Invoices and payments are intentionally still a mixed
Jobber/native world (QuickBooks push, Stripe, the payment-fee tracking,
and the invoicing-mode migration all depend on that Jobber link for
now).

## Next up

1. ~~**Surface unrecognized inbound texts/emails instead of dropping them.**~~
   **Done.** A text or email reply from a number/address that doesn't
   match any customer on file now gets logged to a new `unknown_contacts`
   table (migration 066_add_unknown_contacts.sql) instead of just an
   error in the server log, and shows up in an "Unknown senders" panel
   on the Messages page with the sender's phone number or email, where
   it can be turned into a real Leads row with one click ("Add as
   Lead") or dismissed as noise.
2. ~~**Full one-time data migration off Jobber.**~~ **Done.** Migration
   067 relabeled every existing customer/job/visit from
   `source: 'jobber'` to `source: 'native'` in one pass — this app's
   database is now the system of record for all three, not just a
   mirror. Quotes (no source column) and invoicing/payments were
   deliberately untouched — invoicing/payments stay wired to Jobber
   until a later, separate migration (tracked by the Stage 7 rollout at
   /invoices/routing).

   **Still open:** job 1269 was the one active recurring job whose
   cadence couldn't be auto-inferred from visit history at migration
   time — confirm whether its recurring schedule was ever set to
   semiannual by hand via its "Update recurring schedule" toggle; if
   not, that's still outstanding.
3. ~~**Stop Jobber from writing into this app, except
   invoicing/payments.**~~ **Done**, same cutover. The daily
   customer/job/visit sync crons and their live webhook handlers
   (client/job/visit create/update/delete) are now no-ops — an edit made
   directly in Jobber no longer reaches this app. Invoice, payment,
   payout, and payment-fee syncing are untouched.

   **Side effect confirmed with Ryan (2026-09-15):** this also silently
   stopped the *other* direction — completing/rescheduling/skipping a
   visit in this app no longer pushes that change into Jobber either,
   since `lib/jobberVisit.ts`'s mutations skip calling Jobber for any
   visit whose `source` is `'native'`, which is now everything (see
   `isNativelyManagedVisit`). Confirmed this is fine to leave as-is —
   Jobber-side jobs/visits will just show as perpetually open/incomplete
   going forward, which doesn't matter since Jobber is only still relied
   on for invoicing/payments on customers not yet moved to native
   invoicing.

## Top 10 (November 2026)

Agreed with Ryan 2026-11-15. Items 1-9 approved; 10 waits on Gusto.

1. ~~**Reminder links use the real address.**~~ **Done.** Cron-sent
   links (visit confirm, overdue pay link, quote follow-up) now go out
   as go.valleyturfrevival.com instead of a temporary Vercel address
   (`lib/baseUrl.ts`).
2. ~~**Why some customers don't get or can't open messages.**~~
   **Checked.** `/api/ops/delivery-check?q=<name>` reads Twilio's real
   delivery status and our email log. Result (Nov 2026): 928 of 930
   texts were delivered, and Katie Ray's and Chris Brown's messages were
   delivered too. The likely cause is their phones filtering a text from
   an unknown number, plus Katie Ray having no email on file and Chris
   Brown's emails going delivered but unopened. One invoice text to
   another customer was blocked by the carrier (error 30007) and nobody
   knew, which is what the second list's #1 fixes.
3. ~~**Re-send the invoice at 1, 3, 7, 14 days overdue.**~~ **Done.**
   Daily reminders stay; on those four days the invoice itself (PDF +
   Pay Now) goes out instead of the plain reminder
   (`lib/invoiceReminders.ts`, `INVOICE_RESEND_DAYS`).
4. ~~**Autopay options.**~~ **Done.** Per customer (customer page >
   Autopay): charge when invoiced; pay AHEAD on a set day of the month
   (one invoice for the recurring visits until the next pay date, built
   and charged automatically, previewed in the digest the day before);
   or N days after each invoice. For pay-ahead customers, extras are
   charged right away and a paid-for visit that's skipped is flagged in
   the digest, not refunded automatically. Saving a card charges
   anything already due. Settings > Autopay lists recurring customers
   not enrolled (`lib/autopayPrepay.ts`, `lib/autopaySchedule.ts`,
   migration 105).
5. ~~**Match bank deposits to invoices.**~~ **Done.** Reconciliation >
   Match Deposits suggests the unpaid invoice(s) a deposit pays (exact
   amount only) and marks them paid in one step. Zelle added as a
   payment method (`lib/depositMatches.ts`, migration 106).
6. ~~**Bank feed category rules.**~~ **Done.** "Remember this for
   future bank transactions" on any expense; rules listed on Settings >
   Bank Feed (`lib/expenseRules.ts`, migration 107).
7. ~~**Nightly check for gaps in recurring schedules.**~~ **Done.**
   Daily digest section plus a "Schedule gaps to review" panel on
   Recurring Services with a "This is intended" button
   (`lib/recurringGaps.ts`). Skips made before 2026-11-15 can't be
   matched to a job and need that one-time click.
8. ~~**Page-crash safety net.**~~ **Done.** Crash screen with Try
   Again and, for admins, the real error; every server error logged
   (`lib/pageErrors.ts`), shown on System Health and in the digest.
9. ~~**Broader push notifications.**~~ **Done.** Unknown senders,
   missed calls, payments, autopay failures, low ratings; per-person
   on/off on the Account page; money-related ones admin-only; tapbacks
   filed as a quiet reaction (`lib/pushKinds.ts`, `lib/tapbacks.ts`,
   migration 108).
10. ~~**Send timeclock hours to Gusto.**~~ **Done (2027-01-01).** Crew > Payroll
    downloads a file to upload in Gusto (Gusto has no direct connection for
    a customer's own system).

## Top 10, second list (November 2026)

Proposed 2026-11-16. Ryan picked 1, 4, 7, 8, 9 and 10; the rest are
parked.

1. ~~**Track whether each text was delivered.**~~ **Done.** Every
   customer text asks Twilio to report back
   (`lib/twilioSend.ts`, `/api/webhooks/twilio-status`); the result shows
   on the message thread and customer page, failures are listed in the
   daily digest, and an automated text that fails is emailed to the
   customer once if they have an email (`lib/twilioDelivery.ts`,
   migration 109).
2. **Get customers to save the business number.** Parked.
3. **Text back missed calls.** Parked.
4. ~~**Needs-reply view and saved replies.**~~ **Done.** Messages >
   Needs reply (customer wrote last, nobody on staff has answered,
   longest wait first) with a "No reply needed" button; saved replies in
   the reply box with {first_name}; customers waiting over a day show in
   the daily digest (`lib/needsReply.ts`, migration 110).
5. **Warn before a saved card expires.** Parked.
6. **Price increase tool.** Parked.
7. ~~**Finish leaving Jobber.**~~ **Done (the report).** Settings >
   Leaving Jobber shows who is still invoiced through Jobber, unpaid
   Jobber invoices, payments that came through Jobber, the syncs still
   running, and a safe-to-cancel verdict (`lib/jobberExit.ts`). Moving
   the remaining customers over is still done from /invoices/routing,
   and the Jobber syncs get switched off once the report is clear.
8. ~~**Tax-time package.**~~ **Done.** Revenue > Profit & Loss > Tax
   Package: one ZIP per year with profit and loss by month, expenses by
   category and in detail, journal entries kept separate, payments by
   method, and a README (`lib/taxPackage.ts`).
9. ~~**Save the tests, clear out the diagnostics.**~~ **Done.** Tests for
   the logic written this fall are saved in `lib/*.test.ts` (run by CI),
   and 73 one-off debug, lookup, flip and backfill routes were removed.
10. ~~**Business details as settings.**~~ **Done.** Settings > Business
    Details (admin only): name, phone, website and who signs quotes now
    feed customer texts, emails and invoice PDFs (`lib/business.ts`,
    migration 111). The public website pages and the Phoenix time zone
    are still fixed in code.

## Top 10, third list (November 2026)

Proposed 2026-11-16. Ryan picked 4, 5 and 8; the rest are parked.

1. **Recover failed card charges.** Parked.
2. **Credit for skipped prepaid visits.** Parked.
3. ~~**Alert if a scheduled job does not run.**~~ **Done** (see the fourth list, item 8).
4. ~~**Automatic weekly backup.**~~ **Done.** Every Sunday the app saves a
   ZIP of about 80 tables (no passwords or tokens) to a private storage
   bucket, keeps the newest 8, and emails the digest recipients a 7-day
   download link, or a failure notice. System Health has a Weekly backup
   check (`lib/backup.ts`, `lib/backupTables.ts`, migration 112).
5. ~~**Month-end close checklist.**~~ **Done.** Reconciliation > Month-end
   close: per month, bank charges to review, deposits to match, bank vs.
   app balances, failed card charges, unpaid invoices, and the month's
   P&L. Closing saves a snapshot and the month shows "changed since
   close" if invoices or expenses move later (`lib/monthClose.ts`,
   migration 113).
6. **New-lead response timer.** Parked.
7. **Capture why customers leave.** Parked.
8. ~~**Find and merge duplicate customers.**~~ **Done.** Customers > Find
   Duplicates (same phone, email, or name and address). Merging moves
   every invoice, job, visit, payment, message and saved card to the kept
   customer in one transaction, keeps a full copy of the removed record,
   and points late Jobber syncs for the old id at the kept customer
   (`lib/duplicateCustomers.ts`, migration 114).
9. **Crew checklist per visit.** Parked.
10. **Two-step sign-in for admin and manager.** Parked.

## Top 10, fourth list (November 2026)

Proposed 2026-11-24. Ryan picked 7 and 8; the rest are parked.

7. ~~**Payment history and receipts in the portal.**~~ **Done.** Portal >
   Payments lists every payment with date, method, invoice number, tip and
   any refund (partial or full), shows attempts that did not go through,
   and downloads a PDF receipt. Receipts are looked up by the signed-in
   customer's own id, so another customer's id returns 404
   (`lib/portalPaymentsLogic.ts`, `lib/portalPayments.ts`,
   `lib/paymentReceiptPdf.ts`, `app/portal/billing`,
   `app/portal/receipts/[paymentId]`). The card brand and last 4 are not
   shown: the payment rows do not record which card was used.
8. ~~**Alert if a scheduled job does not run.**~~ **Done.** A watchdog
   (`/api/ops/check-scheduled-jobs`, once a day at 8:25am Phoenix, since the Vercel Hobby plan allows only daily crons) compares every cron in
   `vercel.json` against its last run and alerts admins by push and email
   when one is late, failed or stuck, with 24-hour reminders and
   quiet hours overnight. System Health shows the open alerts
   (`lib/cronWatchLogic.ts`, `lib/cronWatch.ts`, migration 120). It is
   itself a cron, so it cannot report if every cron stops.

## Top 10, fifth list (November 2026)

Proposed 2026-11-30. Ryan picked the first item and asked for a quote-speed
timer alongside it; the rest are parked (instant missed-call text-back,
online booking, referral links and credit tracker, automatic follow-up
sequences, HOA and commercial accounts, failed-payment recovery and card
expiry warnings, guarantee and re-clean tracking, crew checklist with
required photos, price increase tool).

1. ~~**Instant lead reply and quote-speed timer.**~~ **Done.** A website
   quote request now texts and emails the customer right away ("we got
   your request, your quote is coming within one business day", with what
   they submitted), once per lead (migration 123, `leads.ack_sent_at`;
   `lib/leadAck.ts`). Admins and managers get a New leads push (any
   source, including QR scans). Leads shows a live "Waiting 5 h" /
   "Quoted in 40 min" under each stage, a Quote Speed panel (typical time
   to quote, % within 1 hour and 24 hours, waiting now, and close rate by
   speed bucket over the last 90 days), and the daily digest lists leads
   with no quote after a day. The clock is wall-clock time, nights and
   weekends included.

## Built since the fifth list (November 2026)

- **Two-step sign-in.** Texted code or authenticator app, recovery codes,
  admin reset from Team; opt-in at /security (migration 125).
- **Voicemail transcripts.** Twilio transcription shown under each
  voicemail (migration 126, `lib/voicemailTranscripts.ts`).
- **Cash flow forecast.** Revenue > Cash Flow Forecast, 9 weeks
  (`lib/cashFlowForecastLogic.ts`).
- **Job costing overhead by revenue share** (migration 124) and a fast,
  incremental Jobber card-fee sync.

## Top 10, sixth list (November 2026)

Proposed 2026-11-28. Ryan: wants 2; interested in 1, 5 and 6; unsure
about 4; 3 already exists (tiered quotes, migration 035); not now on 10.

1. **One-time to recurring conversion queue.** Interested.
2. **Measure the yard from the satellite map on a lead or quote.** Wanted.
3. ~~**Good / better / best quote options.**~~ Already built (tiered quotes).
4. **Prepaid annual plans at a discount.** Unsure.
5. **Marketing return dashboard (spend to leads to customers to revenue).** Interested.
6. **Automatic mileage log.** Wanted. Company vehicle only; the day
   starts and ends at the home/work address. (Route-order suggestions:
   Ryan is not interested, do not bring up again.)
10. **Data health screen.** Not now.

**Never suggest again (Ryan, 2026-11-28):** route order suggestions,
weather/heat watch with reschedule, customer self-service skip/reschedule in the portal, and
service agreements with e-signature.

## Built since the sixth list (December 2026)

- **Yard measuring tool** on the satellite map (migration 127) and the
  "how did you hear about us" question plus Marketing Return (migration 128).
- **Truck page**: automatic mileage log (migration 129) and maintenance log
  with due reminders in the digest (migration 130).
- **Stripe fee repair** (daily), credit card balances shown as amount owed
  in Reconciliation, invoice issue date override (migration 131), expense
  and customer lists no longer cut off at 1000 rows, sidebar reorganized.

- **ACH bank accounts on Autopay** (migration 132). Customers can save a
  bank account instead of a card; debits show as started (clears in a few
  business days), a returned debit becomes a failed autopay charge with a
  push to admins, and reminders wait while a debit is in flight
  (`lib/autopayBank.ts`, `lib/paymentMethodLabel.ts`).

## Top 10, seventh list (December 2026)

Proposed 2026-12-02. Ryan (2026-12-02): not interested in any of these at
this point, so all ten are parked.

1. **After-visit summary to the customer.** Text/email when a visit is
   completed: what was done, before/after photos, next visit date.
2. **Receipt photos on expenses.** Attach a receipt to any expense from the
   phone; a "missing receipt" list; receipts included in the tax package.
3. **Search bar on every page.** Customer name, phone, address, invoice or
   quote number in one box.
4. **Calendar feed for the crew.** Each person subscribes on their phone
   (Google or Apple Calendar) to their assigned visits.
5. **Monday owner scorecard email.** Last week vs the week before and last
   year: billed, collected, new and lost customers, recurring count, quote
   close rate, cash.
6. **Capacity planner.** Booked hours per day for the next 6 weeks vs crew
   hours, from real job times; shows when the schedule is full.
7. **Gift certificates.** Sold on the website through Stripe, redeemed on an
   invoice.
8. **Supply tracking and reorder reminders.** Supplies on hand, estimated
   use per visit, reminder when running low.
9. **Quote win/loss reasons.** Pick a reason when a quote is declined or
   goes stale; report by reason, source and price.
10. **Tax and owner-pay set-aside tracker.** Profit so far this year, the
    percentage Ryan chooses to set aside, and what has actually moved to
    savings (from the bank feed).

## Top 10, eighth list (December 2026)

Proposed 2026-12-07. Ryan picked 1, 2, 3, 5 and 6; the rest are parked
(statement of account, quote price check per
sq ft, infill and add-on due list, team time off, one-time to recurring
conversion queue).

1. ~~**Tip link on autopay receipts.**~~ **Done.** Autopay receipt emails
   and texts link to /tip/[token] ($10/$20/$25 or any amount, Stripe
   Checkout). Recorded as an all-tip payment on the invoice, so it shows in
   Tips Collected and crew tip attribution (`lib/tipLogic.ts`,
   `recordTipPayment` in `lib/payments.ts`).
2. ~~**Double-billing guard during the move off Jobber.**~~ **Done.** A paid
   Jobber invoice issued in the same month stops "Create & Send" with a
   warning (send anyway / save as draft / cancel) and holds automatic
   autopay charges with a push (`lib/doubleBilling.ts`).
3. ~~**Stripe and Jobber payout matching.**~~ **Done.** Match Deposits
   suggests the payout a bank deposit is (exact net amount, within 5 days),
   shows what's in a Stripe payout from Stripe, and files the deposit as
   already-counted revenue (`lib/payoutMatches.ts`, migration 135).
6. ~~**My Day works with no signal.**~~ **Done.** The last loaded My Day is
   kept on the phone; timers, Mark Complete, notes with photos and job
   costs done offline are saved on the phone and sent in order, with the
   time they were tapped (`lib/offlineQueue.ts`,
   `app/components/OfflineSync.tsx`, `public/sw.js`). Timeclock clock in/out
   is not covered yet.

5. ~~**Learn real visit lengths.**~~ **Done.** Schedule > Visit Lengths
   compares each recurring job's scheduled length with real time on site
   from the job timers (union of crew timer segments, middle of the last 6
   timed visits, nearest 15 min) and applies it to upcoming visits and to
   visits generated later (`lib/visitLengthLogic.ts`, `lib/visitLengths.ts`,
   migration 136).

## Top 10, ninth list (December 2026)

Proposed 2026-12-07. Ryan picked 1, 2, 3, 8 and 10. Thinking about 6
(arrival windows in reminders); 5 ("running late" text) is not a no, but
he doesn't want the clutter yet. Not interested: past-due flag on visits,
bank feed alerts for new or changed charges, low cash alert.

1. ~~**Invoice automatically when a visit is completed.**~~ **Done.** Off
   until turned on in Settings > Autopay (migration 137). Uses the visit's
   price override or the job's priced line items plus one-time charges,
   then sends or charges autopay like Create & Send. Visits it can't do
   stay on Ready to Invoice; the daily email lists both
   (`lib/autoInvoice.ts`, `lib/visitInvoiceLines.ts`).
2. ~~**Timeclock works without signal.**~~ **Done.** Same phone queue as My
   Day; the Timeclock page is kept on the phone too.
3. ~~**"Last time" on My Day cards.**~~ **Done.** The last visit date and the
   latest notes and photos for that customer.
8. ~~**Website lead source captured automatically.**~~ **Done.** Ad click ids,
   campaign tags, referring site and landing page in a 90-day cookie, saved
   on the lead with the channel it points to (migration 138); used by
   Marketing Return and new customers when "how did you hear" is blank
   (`lib/leadAttributionLogic.ts`, `lib/attributionCookie.ts`).
10. ~~**Daily load-out list.**~~ **Done.** My Day > Load-out list (any day)
    and an email at 6:20pm for tomorrow: infill and OxyTurf per stop from the
    customer's history (same service first) or turf size, totals with 10%
    extra rounded up, and usual equipment (`lib/loadOut.ts`,
    `/api/ops/send-load-out`).

## Top 10, tenth list (December 2026)

Proposed 2026-12-08. Ryan: interested in 5 and 9 for later (bring them
back the next time he asks for a list); not interested in the rest (add-on
charges from My Day, "couldn't service" button, default crew per recurring
job, schedule by crew member, turf condition rating, mileage in the tax
package, end-of-day wrap-up, text a photo from My Day).

5. **Voice notes on My Day.** Interested, later. A microphone button on the
   note box so the crew can talk instead of type; the phone turns it into
   text.
9. **Access info link for new customers.** Interested, later. Before the
   first visit, text a link to a short form for gate code, pets, where the
   turf is and crew notes; it fills in the Property Profile.

## Top 10, eleventh list (December 2026)

Proposed 2026-12-12. Ryan picked 2 and 1. Not interested at all in 5
(Thumbtack/Angi/Yelp lead import), 8 (after-hours auto-reply) or 10
(holiday check). No answer yet on 3 (to-dos), 4 (customer map), 6
(timecard approval), 7 (quote templates), 9 (photo markup).

1. ~~**Vacation hold.**~~ **Done.** Customer page > Vacation hold: pick the
   days away; the recurring visits in that window come off the schedule,
   the generator skips those dates, and service resumes on its own after
   the end date. Billing (Ryan's call): a pay-ahead month that touches a
   hold is not charged automatically; he gets one alert and bills by hand. "End hold now" puts the remaining visits back.
   Migration 140.
2. ~~**Customer tags.**~~ **Done.** Tags like Gate code, Dog, HOA on the
   customer page; filter Customers and Campaigns by tag; chips on My Day
   and the schedule. Migration 139.
4. ~~**Customer map.**~~ Dropped: Customers > Customer Map (/map)
   already does this.

## Top 10, twelfth list (December 2026)

Proposed 2026-12-14. Held from the tenth list and brought back with it:
voice notes on My Day, access info link for new customers.

1. **Save Jobber history before cancelling Jobber.** Copy every old Jobber
   invoice and quote PDF and visit photo into the CRM so nothing points at
   Jobber once the subscription ends.
2. **Account credits.** Overpayments and goodwill credits sit on the
   customer and are applied to the next invoice (or autopay charge)
   automatically.
3. **HOA / multi-property accounts.** One billing contact over several
   properties; one combined monthly invoice.
4. **Channel preference per customer.** Text, email or both, per message
   type (reminders, invoices, receipts) instead of all-or-nothing opt-out.
5. **Deposit and card on file when a one-time quote is approved.**
6. **Restore button.** Undo a deleted visit or cancelled job from the
   audit log.
7. **Clock-in reminder.** Push when the crew reaches the first stop
   without clocking in.
8. **Balance sheet and owner draws by owner.** For the S corp return and
   keeping the two 50/50 owners' draws even.
9. **Speed pass on the slowest phone pages.**
10. **Late fees on overdue invoices.** Optional, with per-customer
    exemptions.

## Top 10, thirteenth list (December 2026)

Proposed 2026-12-20. Ryan picked 2, 4 and 9 (built); 1 and 7 he already has;
not interested in the rest. (The twelfth list never got an answer.)

1. **Jobber shutdown checklist.** One page that checks what's left in
   Jobber (unpaid Jobber invoices, payouts not yet matched) and, when
   it's all clear, turns off the last syncs in one step.
2. **Job costs that fill themselves in.** Fuel from the Truck mileage log
   and labor from job timers saved straight to each visit, so Log Job
   Costs is a quick check instead of typing.
3. **"Already reviewed" tracking.** Mark customers who left a Google
   review so review requests stop going to them, with a thank-you.
4. **Email bounce alerts.** Flag customers whose invoices or reminders
   bounce, so a bad address gets fixed.
5. **Partial payments.** Record part of an invoice (check, cash, Zelle,
   card) and keep the rest open; today a manual payment marks it paid.
6. **Spanish messages per customer.** Preferred language for automated
   texts and emails.
7. **Crew "My hours" page.** Hours this week and pay period in Timeclock.
8. **January year-in-review email** to recurring customers (visits,
   photos) with a referral ask.
9. **"Text us" button on the website** that opens a thread in Messages.
10. **Monthly service report for HOA and commercial customers.** Visits,
    photos and notes for the month as a PDF for their board or manager.

## Top 10, fourteenth list (December 2026) - AI, CFO, outside the box

Proposed 2026-12-20.

1. **Copilot that takes action.** The existing (read-only) Copilot can
   also do things after you confirm: text a group, draft a quote, move a
   visit, log costs.
2. **AI reply drafts in Messages.** A suggested reply for each incoming
   text/email using the customer's history; you edit or send.
3. **AI phone receptionist.** Answers missed and after-hours calls,
   answers common questions, takes quote requests into Leads.
4. ~~**AI CFO monthly memo.**~~ **Built** (Reports > CFO Memo, migration
   145). Hidden (2026-12-31) until ANTHROPIC_API_KEY is set in Vercel, then
   it shows on Reports by itself. Don't raise the key; he'll say when.
5. ~~**What-if planner.**~~ **Done.** Reports > What-If Planner.
6. **AI quote drafts from customer photos.** Website photos read for
   size, condition and pet odor; a draft quote from the pricing grid.
7. **AI photo check.** Flags blurry/missing before-and-after photos and
   picks the best pair for the gallery and Google posts.
8. **Neighbor postcards on autopilot.** After a visit, postcards to
   nearby homes (direct-mail API), tracked with a QR code.
9. **Pay over time for big jobs.** Affirm/Klarna through Stripe on
   large one-time quotes.
10. **Rewards program.** Points for referrals, reviews and autopay,
    redeemed for add-ons.

Ryan: #4 and #5 now; the other AI items not ready yet.

## Fifteenth list (December 2026) - COO, CTO, marketing, HR, service, CX

Proposed 2026-12-21. Ryan is most interested in the CTO and Customer
Experience items, but not ready for any of them yet.

- **CTO:** monthly tech bills page (Twilio, Google, Resend, Vercel,
  Supabase, Stripe fees, alert on a jump); outside uptime check (Supabase
  pg_cron texting through Twilio was the preferred setup); demo mode
  (separate demo site with its own fake database).
- **Customer Experience:** "who's coming" with the tech's name and photo
  (photo on a link page, not MMS); live ETA link (crew phone location
  while My Day is open; no truck GPS today); new-customer welcome texts
  (could absorb the access info link from the tenth list).
- **Others offered:** overrun alert, morning truck check, expiration
  tracker, partner referral tracker, before/after share kit, street
  density report, onboarding checklist, skills sign-off, time-off
  requests, issue tickets and re-cleans, thread assignment, call
  wrap-up note.

## Sixteenth list (December 2026) - payroll, ERP, subscriptions, website

Proposed 2026-12-22. Ryan picked 1, 10 and 11 (built); no answer on the
rest.

1. ~~**Year-end tip report for W-2s.**~~ **Done.** Timecards > Tips by
   Year (migration 149).
2. **Overtime and Arizona sick time on Timecards.**
3. **Budget vs. actual on Profit & Loss.**
4. **Equipment register for depreciation.**
5. **Earnings per crew hour** by service, city and customer.
6. **Staying power**: how many new recurring customers last 3/6/12 months.
7. **House handoff** when a customer moves.
8. **Standby list** for canceled visits.
9. **Goals** on the Dashboard.
10. ~~**Google search opportunities.**~~ **Done.** Website & Speed >
    Easiest wins.
11. ~~**Unfinished quote rescue.**~~ **Done.** Leads (migration 150).
12. **Crew spotted it**: photo of a problem becomes a draft quote.
13. **Product safety sheets.**
14. **See the portal as a customer.**

## Seventeenth list (December 2026)

Proposed 2026-12-24, each one checked against the code and every list
above first. Ryan picked 1 and 5 (built). Not doing 3: few phone calls,
most quotes come from the web, and QR codes already track ads. No answer
on 2, 4 and 6.

1. ~~**Quote page that sells.**~~ **Done.** Photos from their city, Google reviews on
   the quote link (Ryan: no "insured" on quotes); "I'm still interested" on expired quotes.
2. **HOA and commercial prospect list**, with a one-page proposal.
3. **Phone number per ad**, so a call records which ad it came from.
4. **Chargeback alert.** DONE 2026-12-25 (`lib/disputes.ts`, migration
   161): email, push and a red banner on the Dashboard, plus a daily check.
5. ~~**Sign out removed team members right away.**~~ **Done.** A sign-in lasts up to 30
   days even after the login is turned off.
6. **Take "Valley Turf" out of the code** so a second business can use it.

## Eighteenth list (December 27, 2026)

Picked 1, 2, 4 and 10; asked about 8.

1. ~~Fill in where customers came from, from Jobber's lead sources.~~ **Done.**
   Settings > Jobber History loads them, only where the customer had none.
2. ~~Show what was on the old Jobber invoices and quotes.~~ **Done.** Line
   items, notes and turf size, on the customer's Invoices and Jobs tabs.
3. Search every message. *(no answer)*
4. ~~Tasks with a date.~~ **Done.** Task List has a day and a customer; Remind
   is on the customer page and on Deactivations; due tasks show on the
   Dashboard and in the morning email.
5. Fill an open day. *(no answer)*
6. Odor readings. *(no answer)*
7. Chargeback packet. *(no answer)*
8. ~~Practice restore from the weekly backup.~~ **Built (2026-12-28).** The old
   file had rows but no structure, and 17 tables (mileage, truck service,
   holds...) weren't in it. Migration 169 adds the structure;
   `scripts/restore-backup.mjs` rebuilds from the file alone, and `--practice`
   does it on a throwaway database and compares every value. A test fails if
   a new table isn't given a decision in `lib/backupTables.ts`.
   Passed on Ryan's real data the same night. Photos and documents go to his
   Google Drive nightly (migration 170, `lib/fileCopy.ts`).
9. 1099 check. *(no answer)*
10. ~~Tighter pages everywhere.~~ **Done.** Full width (`max-w-[1800px]`), lists
    two or three across on a wide screen, one line per invoice, less padding,
    explainer text dropped. Forms, a single quote and a message thread stay narrow.

## Nineteenth list (December 29, 2026)

Checked against every list above, the code and the live numbers. Ryan picked 10, 1, 3 and 4 (built 2026-12-30). No answer yet on the rest.

1. Offer a recurring plan when a one-time quote is accepted.
2. Save-the-plan step before a cancellation (smaller plan, or pause with a restart date).
3. Campaign audience for people who never had a service, with an unsubscribe link.
4. Quote starts on the homepage itself.
5. Neighborhood pages (Sky Crossing first).
6. Door-knocking log on the phone.
7. Door hangers around each stop, logged from My Day.
8. Ask new customers with no source how they heard, one tap.
9. Gmail messages in Needs reply.
10. Clean up city names and spam sign-ups.

## Twentieth list (December 31, 2026)

From what Jobber, Housecall Pro, Skimmer (pool routes) and Hercules customers
shipped in 2026, checked against every list above and the code. Ryan picked 1, 2, 3, 8 (built) and
9 (waiting on Google). No answer on 4, 5, 6, 7 and 10.

1. ~~Stars on autopay receipts.~~ **Done.** For us only (his call): never sent on
   to Google. Anyone rating can add a comment (migration 177).
2. ~~Names behind each month's new and lost recurring revenue.~~ **Done.** A
   changed schedule no longer counts as a new customer.
3. ~~Google reviews on city pages from customers in that city.~~ **Done.** The
   words come from Paste From Google on Marketing > Reviews.
4. Turn a Google review into a post picture.
5. Short video on a quote.
6. Tell the crew when today's or tomorrow's schedule changes.
7. One list of alerts, each marked handled for everyone.
8. ~~Search by address in the top search bar.~~ **Done.**
9. Google profile calls, directions and clicks on How We're Showing Up. Google
   only allows it once the profile has been verified 60 days: apply about
   March 2, 2027.
10. Read-only connection so Claude can answer questions from the CRM (his
    Claude account, no API key).

## Cleanup list (January 1, 2027)

**His rule (2027-01-01): simplify how it looks, never lose data. Every figure and
column on a page being combined or removed has to be somewhere afterwards; show
him a mockup first and say where each one went.**

He's good with everything removed before January 1, 2027, so none of it comes back
(Command Center, Seasonal Trends, Profitability Alerts, the margin-by-month table),
and with Payments having no Type column (refunds say so under Paid With).

Build what the mockup shows, and check the finished page against it side by side
before saying it's done (the first Invoices & Payments didn't match).

Visits on Crew are the ones each person is assigned on the Schedule, not job
timers, and have to match it. Stripe's landing days are read in UTC; reading them
in Phoenix time made every deposit look a day early until January 2027.

Asking Stripe is free; the only limit is 10,000 reads a month, or 500 per payment
if that's more. Landed deposits are remembered for 30 days and the rest for ten
minutes (lib/payoutMatches.ts, lib/stripePayouts.ts).

Ryan asked for ways to simplify what's already built. Checked on the live pages. Ryan is doing them in
order: 2, 3 and 4 first (his 1 to 3), then 1 and 9 (his 8 and 9).

1. ~~Morning email shows only sections with something in them.~~ **Done** (`lib/digestEmail.ts`).
2. ~~Command Center goes~~ **Done**; it repeated Dashboard, Crew Status and Customer Intelligence.
3. ~~Seasonal Trends and Profitability Alerts go~~ **Done.** Revenue has the last 12 months vs. the year before; Job Costing Analytics flags under 30% (was: Trends shows an 85.5% margin because costs weren't tracked before Aug 2026).
4. ~~Old overhead goes~~ **Done.** Overhead comes from Expenses; the old rows are folded away on Materials & Costs. All six ended Dec 2025, so P&L's Fixed Overhead column is $0 all year.
5. ~~Invoices, Transactions and Stripe Payouts on one page.~~ **Done.** One list, a line per invoice with its payment on it, and Stripe Deposits as one line above it that opens (`app/(platform)/invoices/MoneyPage.tsx`, `lib/moneyListLogic.ts`). The In Bank day needs migration 178.
6. ~~Crew Status, Timecards and Team Performance on one page.~~ **Done.** Operations > Crew (/crew-status), no tabs: right now at the top, one table of hours, pay, tips and visits, and a person's row opens to their clock-ins and tips. He isn't a fan of hiding things behind tabs, and likes pages calm.
7. ~~Jobs, Recurring Services and Visits on one page; drop the "Native job" label.~~ **Done.** One list, a line per job that opens to its visits (`app/(platform)/jobs/JobsPage.tsx`, `lib/jobListLogic.ts`). New jobs with no date are always at the top, then schedule gaps.
8. ~~Referral Sources into Marketing Analytics; Website Reviews setting into Reviews.~~ **Done.** "How Customers Found You" (with Edit Choices) and "On the Website", both open to start with, at his request.
9. ~~Customer page: Needs Attention lists problems only, not good margins.~~ **Done.** One line per kind of problem; the box is hidden when there are none.
10. ~~Every page listed in one place.~~ **Done.** The Reports page is gone (/reports goes to Revenue): Profit & Loss and Cash Flow are in the Financial menu; Recurring Revenue is a button on Revenue, Year-End Books on Profit & Loss, What-If Planner on Cash Flow, Job Costing Analytics on Log Job Costs. Marketing > Website & SEO is How We're Showing Up, with buttons to Website & Speed and Map Rankings. Team and Permissions are only in Settings.
11. ~~Clean up the Customers page.~~ **Done.** Four tabs instead of seven: Overview (property, contacts and, closed at the bottom, settings), Visits, Jobs & Billing (one invoice list with autopay, jobs and quotes beside it), Messages & Notes side by side. Old tab links still work. Each card saves only its own fields (`saveCustomerProfile`).

## Twenty-first list (January 2, 2027)

He likes all of it except 5 for now. Built in his order, mockup first for the
Messages screen.

1. ~~One text to a group he picks, each with their own first name.~~ **Done.**
2. ~~Send Later on texts and emails.~~ **Done** (migration 183).
3. ~~Booking from the text itself~~ **Done**: "We will see you on Saturday the 9th at 8 AM"
   offers to book it as it's sent (his idea, instead of a separate button). Most
   customers already have a visit with no time set, so it moves that one.
4. ~~HOA invoices made on the 1st.~~ **Done** (migration 182).
5. Suggest bank payments to people on autopay. **Not now**: he just got them to
   set up cards. He'll say when.
6. ~~Messages on one screen.~~ **Done.**
7. ~~Visit Lengths said 24 hours for visits with no time set.~~ **Done.**
8. ~~Long descriptions off the Settings pages.~~ **Done.**

Declined the same day: a next step for each cancellation, earnings per crew hour.

## Already settled - read this before suggesting anything

- Permissions (2027-01-02, his mockup): a switch for everything on the sidebar, smaller ones under it, and
  six that hide things on any page (prices, billing, costs, other people's pay, contact details, past visits).
  Columns for Manager, Staff and anyone different. All of it is in `lib/accessRules.ts`: **every new page goes
  in PAGES there** (unlisted is admin only, and a test checks), and every new action starts with
  `userWhoCan`/`requireCan` (`lib/access.ts`). `proxy.ts` checks every page, clicked or typed. In the browser,
  `useAccess()` (`AccessProvider.tsx`); `Link` already turns a link they can't open into plain text or hides it.
  Strip prices and phone numbers on the server, not just on screen. On My Way, timers, notes and photos always
  work; My Day's Message and Call work with Messages off, for customers on their own visits
  (`lib/theirCustomers.ts`). Crew doesn't get Truck: it's the maintenance log (his words). Saved in
  `access_switches` (migration 184); until something is saved, the old `role_permissions` decide.
- Messages (2027-01-02, his mockup): one screen, in `app/(platform)/messages/layout.tsx`:
  calls on one line, the list on the left (`lib/inbox.ts`), the conversation on the
  right, newest first with the reply box on top. A day and time in the text offers
  to book it (`lib/bookingText.ts`, `lib/bookFromText.ts`): it moves the visit they
  have, gives a date to a job waiting for one, or makes a new one. A question ("Can
  we come Sunday at 9?") doesn't book unless he picks Send and Book. That text counts
  as the visit's booking confirmation.
- Send Later and Text a Group (2027-01-02, `lib/scheduledMessages.ts`): one table,
  checked every 5 minutes. One they answered first, or that's 3 hours late, is held
  and shown in Needs You instead of sent. Group texts leave out anyone opted out
  or marked Do Not Contact. Nobody starts picked (over 100 are due for a check-in),
  and Pick All skips anyone texted in 14 days or marked as done with us. Mockups use made-up people only: he
  took example replies for real ones.
- Monthly invoices (2027-01-02, `lib/monthlyInvoices.ts`): for customers on a
  plan who aren't on autopay, a box under Jobs & Billing makes their invoice on
  the 1st, and either waits for him (Needs You lists it) or sends it. The price is
  the recurring job's. One a month, ever: a same-amount invoice made by hand
  counts as that month's, and any other invoice that month makes it wait. Runs
  with the morning autopay job, and attaches the month's visits so they don't
  show up as still to invoice.
  Lehi Cove and Hampton Villas send on their own (his call). Unpaid ones get an
  email 2 and 5 days past due, then no more, even with automatic messages off.
- Speed pass (2027-01-01, he asked that moving things around never costs
  speed): what slows a page is reads that wait on each other, about 0.1
  second each. Ask for everything that doesn't depend on something else
  together (`Promise.all`, `startEarly`), read long lists with `fetchAllRows`
  (later pages are asked for together, so build the query inside the
  callback), and on a page with tabs only read what the open tab shows. The
  server runs in Oregon (pdx1).
- Customers (2027-01-02): one page, no page numbers: On a Plan, then closed
  sections (`lib/customerStage.ts`), and search covers everyone. The Customer
  Map and Campaigns use the same plans, read from jobs
  (`lib/customerStages.ts`), not the recurring_customers view, which missed
  six people. Plan Price took the place of Profit (his call): costs are only
  tracked since August 2026, so lifetime profit read as everything they paid.
- Plan names (2027-01-02): Weekly, Biweekly, Monthly, Bimonthly, Quarterly,
  Triannual, Semi-Annual, Annual everywhere staff look (`lib/planNames.ts`),
  in the color Settings > Schedule Colors gives their visits. Monthly is
  always the maintenance color. Quotes and the portal keep plain words.
- Dashboard (2027-01-02, his mockup): five tiles, then Needs You and Coming Up,
  then the month. Needs You (`lib/needsYouLogic.ts`) has a line only for what has
  something in it: disputes, replies, leads and quotes, overdue invoices, visits
  to invoice, costs to log, past visits nobody marked done, tasks.
- Materials & Costs (2027-01-02, his mockup): one line a person, with old rates
  behind it (`lib/payRateList.ts`); retired equipment is its own closed list.
- Customer emails (2027-01-02): Gmail is checked every 10 minutes now that
  Vercel is on Pro (a schedule more often than daily fails to deploy on the free
  plan), and customers' emails count in Needs Reply, from that day on
  (`lib/recentGmail.ts`). Still never counted as unread.
- Faster lists (2027-01-02): pages that go through every job, visit or customer
  use `lib/wholeTables.ts` (one answer from the database, migration 180). Never
  build an `Intl` formatter inside a loop or a helper called for every row: make
  it once at the top of the file. A day in Phoenix is `phoenixDayOf`, plain
  arithmetic.
- Service names (2027-01-02, his pick): a job or visit title is just the
  service ("Initial Full Cleaning", "Monthly Maintenance"), never the customer's
  name. The list, and the Service menu on the job forms, is
  `lib/serviceTitles.ts`. Migration 179 renamed what was on file and kept every
  old name in `old_title`; old invoice subjects weren't touched. How work is
  sorted into services is one database function, `service_kind`. Only monthly
  plans switch between Maintenance and Full Cleaning by month (`visitTitle`).
- Cash, Next 9 Weeks (2027-01-01): a box on Profit & Loss, not a page
  (/revenue/cash-flow redirects; What-If Planner is a button on Profit &
  Loss). Spending was about double: paying the card counted again on top of
  what was bought on it, and loan interest counted twice. The loan is its
  regular $2,253.33 a month (`REGULAR_LOAN_PAYMENT`); what he pays extra isn't
  in the forecast.
- Next 12 Months and Cash Flow (2027-01-01): both come from the schedule
  (`lib/revenueForecastLogic.ts`), one-off work from the same month a year
  earlier. The old database views (forecast_next_12_months_final and what it
  reads) aren't used anymore.
- Recurring Revenue (2027-01-01): weekly and every-2-weeks plans are one flat
  price a month (Lehi Cove $500, Hampton Villas $200, Karen Contreras $75,
  Melissa Domblisky $70), not per visit. A customer joins once, on the
  cleaning that led to their plan, and leaves once; changing plans is neither
  (`lib/recurringRevenueLogic.ts`). Show the real price ("$562.50 every 6
  months"), not a monthly average, next to a name, and each month's change by
  the year: most plans don't charge monthly.
- Links & QR Codes (2027-01-01): no page of their own (/codes redirects). The
  box on Marketing Analytics lists them, + New adds one, and each opens its
  campaign page with the QR code, Copy Link, Download, Edit and Retire
  (`app/(platform)/campaigns/[slug]/`). Retired ones are a closed list at the
  bottom of the box; the code keeps working and still counts. Taps are phones
  only, computers on a closed line. Marketing Analytics stays 3 columns wide.
  Audit Log opens from Settings, not the sidebar. Materials & Costs: the add form
  starts closed.
- Google reviews (2026-12-31): Marketing > Reviews lists customers after a
  finished visit; nothing goes out unless he presses Send (his call, "at
  first"). Each can be Send, Not This Time, Never Ask or Already Left One, and
  the customer page has the same as a tag under the name. Never asked again
  within a year. Automatic sending exists in Settings > Notifications and is
  off; don't push him to turn it on. The rating page's Google link is now
  offered at every star count.
- Expenses (2026-12-31): one card per category, biggest first, opening to its
  charges; a vendor with three or more is one line that opens again. Add
  Expense and Recurring Charges Check start closed, side by side. The bank
  accounts sit at the top (`BankAccounts.tsx`); the Reconciliation page is gone
  and redirects here. Each account, Match Deposits and Month-End Close still
  live under /reconciliation/.
- Marketing Analytics (2026-12-31): Marketing Return and the old scan Analytics
  page are one page in the Marketing menu (/revenue/marketing-return; /analytics
  redirects). It counted CRM invoices twice before, so older revenue and return
  figures were about double. Link and QR taps count phones only; clicks from
  computers are nearly all bots and are shown apart. Referral Sources opens each
  source to its customers.
- Revenue and Customer Intelligence (2026-12-31): Revenue opens on This Month.
  Top Customers (with an All Time tab), Top Zip Codes/Cities and Revenue by
  Service sit side by side, one card per line, and follow the date filter; a
  zip, city or service opens to its customers. The "ranked by" choices are gone.
  Customer Intelligence is Recurring Opportunities, Reactivation Pipeline and
  Deactivations, no stat tiles and no date range. The Reactivation page was
  folded into it (`ReactivationColumn.tsx`); /reactivation redirects. "Not a
  cancel" isn't shown under Deactivations. Both pages use the same card
  (`app/components/Cards.tsx`).
- Customer messages (2026-12-31): Ryan went through every text and email. The
  everyday wording is in `lib/customerMessages.ts`, greetings in
  `lib/greeting.ts` (first name for people, "Hello," for businesses and HOAs),
  service names in `lib/serviceNames.ts`. The visit reminder asks for dog waste
  and the gate, NOT keeping pets inside. The autopay receipt doesn't say there's
  nothing to do. Overdue: friendly before day 5, plainer after; daily after day
  7 until paid is his own rule (2026-09-20, kept 2026-11-15). An expired quote
  gets no reminder. Review requests stay off until he turns them on.
- The stars on invoice emails sent customers to the staff login until
  2026-12-31 because `/rate` wasn't public. Pages opened by a token link must be
  in `lib/customerLinks.ts`; a test checks.
- Quote messages (2026-12-31): accepting on the quote page texts and emails the
  customer what they agreed to. "Ask a Question" on the quote goes to Messages.
  "Send Booking Confirmation" is a button on visits more than 4 days out, never
  automatic, because Ryan moves visits around first; if the date changes after
  it's sent, the button becomes "Send the New Date". Wording is in
  `lib/customerConfirmationsLogic.ts`. Declining asks for an optional reason
  (`lib/declineReasons.ts`), shown on the Quotes list and in the alert. "I'm not
  ready yet" adds a task to check back in 3 months; we don't ask them.
- Payroll (2027-01-01): Gusto files the taxes; the CRM only makes the hours and
  tips file (`lib/payrollLogic.ts`). Pay periods are two weeks, Sunday to
  Saturday, from December 20, 2026, after a short December 16-19 one
  (`lib/payPeriods.ts`). Arizona registration is filed and workers' comp starts
  January 2, 2027. 2026 is being cleaned up with a CPA.
- Raises (2027-01-01): a new pay rate on Team has a start day. Hours before
  it keep the old rate, and time saved on visits from that day on is
  re-priced (`lib/laborRates.ts`, `lib/laborRateHistory.ts`). Finnley went to
  $17.50 on 2026-12-20.
- Leads & Quotes (2027-01-01): one page, one line per person
  (`lib/leadsAndQuotesLogic.ts`). Active is anyone still in play, people
  waiting on Ryan first. Accepted, Expired, Declined or Lost and Can't Quote
  are closed sections. Expired quotes are NOT something he owes anyone; only
  "I'm still interested" brings one back to Active. An accepted quote stays in
  Active only if its job was never made, and a job he made by hand counts
  (`lib/quotesWithoutJob.ts`). /quotes shows the same page.
- Customer Map (2027-01-01): the count buttons (door hangers and Moved to Lead
  too) show only the dots picked; By Area under the map counts every zip code or
  city, and a row shows just that area. A dropped pin has no address, so it
  counts toward the closest customer's zip (`lib/mapAreas.ts`).
- Customer portal (2026-12-31): five pages, Home, Visits, Billing, Messages and
  My Info. Requesting service is just a message now (the old form never alerted
  anyone). An upcoming date shows once its booking confirmation is sent or it's
  4 days out. Linked from the website, invoice emails and receipts.
- Plans on quotes (2026-12-30): next to Accept, monthly maintenance and regular
  full cleaning. Ryan types both prices on each quote (they vary by location),
  never filled in from Service Pricing; blank means not offered. Full cleaning
  is one price whatever the frequency, and the customer picks the frequency.
  No discount. Picking one adds a task to set it up; nothing is scheduled by
  itself (`lib/quotePlans.ts`). Jobs can repeat once a year (migration 174).
- Campaigns (2026-12-30): "Never Had a Service" is email only (they never
  agreed to texts) and leaves out anyone added in the last 90 days. At most 75
  emails a go: Resend's free plan stops at 100 a day, invoices included.
  Anyone sent a campaign in the last 30 days is skipped, so the next batch
  carries on. Every campaign email has an unsubscribe link and the mailing
  address from Business Details.
- Bot sign-ups (2026-12-30): `lib/spamLogic.ts` saves them on Leads as Lost,
  with no customer and no alerts. Cities are tidied by the database (migration 173).
- Calling (2026-12-28): Messages > Call takes a name or a number, and Call on
  the customer page rings any of their numbers or logs one. Phone numbers are
  saved as (480) 555-0123 by the database itself (migration 171); the
  originals are in `phone_originals`.
- Jobber is gone (2026-12-29): Ryan has no access, everything worth keeping
  was copied in, and the import page is deleted. Don't mention Jobber on any
  page (`lib/noJobberWording.test.ts` checks). Table and column names such as
  `jobber_client_id` stay; the data hangs off them.
- Built since the lists above were written: balance sheet, owner draws,
  equipment list, documents and the Google Drive backup (twelfth list 8,
  sixteenth list 4). Full vs. Maintenance month labels are done too
  (`lib/nativeJobs.ts`).
- Ryan bought the business in September 2025. Invoices before that belong
  to the previous owner.
- The purchase, the second mortgage and the 2025 books have been covered.
  Don't raise them again unless he does (2026-12-24).
- Every website quote has been sent and has had its text and email
  reminders. Don't suggest chasing them (2026-12-24).
- Not interested (2026-12-24): before/after photo buttons on My Day,
  receipt photos on expenses (second no), quote follow-up texts.
- Jobber and QuickBooks are fully disconnected (2026-12-24, migration
  158): no syncs, webhooks, sign-ins or pushes. The jobber_* tables and
  names stay because they hold this app's own data. Everyone is billed
  from the CRM. The same-month double-billing check stays; it stops
  mattering after December 2026.
- Scan of 2026-12-25 (fixed): Supabase returns at most 1000 rows per
  request, silently. Read big tables with `fetchAllRows`, look up ids with
  `selectByIds` (never a hand-made 500-id batch); `lib/rowLimit.test.ts`
  checks this. What's owed comes from `lib/outstandingInvoices.ts` and card
  fees from `lib/processingFees.ts`, on every page. Long lists of edit forms
  are built only when opened (`ExpenseGroup`, `ReactivationBucket`,
  `CategoryJobs`).
- `.limit(5000)` still returns 1000. Customer pickers read everyone with
  `fetchAllCustomers`; the same test now fails on any limit over 1000.
- Speed pass 2026-12-25: anything `app/(platform)/layout.tsx` can reach
  runs on every page, so big libraries (pdfkit, stripe, web-push) load only
  when used, and nothing in the browser imports supabase-js (photo uploads
  use `lib/signedUpload.ts`). The layout and Dashboard don't wait for the
  unread count or Stripe. What's left is the server waking up: on Vercel's
  free plan it dozes off after about 30 quiet seconds, so a keep-awake
  timer doesn't work (tested 2026-12-26). Tap readings before this date
  were counted more than once and included taps that opened another app.
- Map Rankings (Reports, 2026-12-26, migration 163) is the Google Maps
  grid tool: weekly cron, scans monthly. Ask Google only for `places.id`
  (free); any other field makes each dot a paid lookup. Google's rules:
  keep place ids only, and draw results on a Google map only.
  Better/worse compares dot by dot with an earlier day's scan; a dot we're
  missing from counts as 21st, so falling off never looks like a gain.
  Changing the grid breaks comparisons: give a redrawn map a new area key.
- Job Costing Analytics job lists sort by margin, strongest first
  (2026-12-26); tap a heading to change it. Jobs with no costs go last.
  One line per job and a wider page: Ryan wants no sideways scrolling.
- Visits with no time set (2026-12-26, `lib/visitTime.ts`) are stored as
  midnight to 11:59 PM. They say "Any time", customers get only the date,
  and they don't count toward scheduled hours.
- Customer Emails (2026-12-28, migration 167, `lib/gmail.ts`): Gmail
  messages to and from customers, by address only; nothing else in the
  mailbox is searched for. Daily, plus the history once. Not counted as
  unread. Replaces the forwarding idea he wasn't ready for in November.
- Jobber messages (2026-12-28, migration 166, `jobber_messages`): texts
  and emails copied out before the account closed, loaded from a file at
  Settings > Jobber Messages. Kept out of contact_history on purpose, so
  old texts never look unread or unanswered. The file has customer
  messages in it: never commit it.
- Deactivations (2026-12-28, `lib/deactivation.ts`): anyone whose
  recurring plan is closed shows up right away; plans still open keep the
  old rule (two missed cycles). A "Permanently canceled" reason counts,
  and "still active" picked before they canceled doesn't.
- How We're Showing Up (Reports, 2026-12-26): last 28 days vs the 28
  before, plus 12 monthly bars. Nothing is saved for it; Search Console
  keeps the history. Competitors' ratings are looked up live only.
  Google only started counting in late November, so those tiles don't
  compare until there are two full windows.
  Ryan's picked competitors (migration 165, `watched_companies`) are
  always in it: Dino, Turfs Up Dude, Turf Dad, Valley Turf Pros, Renew
  Turf and Squeaky Clean to start.
- Pending card charges (2026-12-26, migration 164, `lib/bankFeedLogic.ts`):
  a posted charge replaces its pending one and keeps the reviewed category;
  charges the bank doesn't count yet are left out of the Reconciliation
  balance but stay in expenses.
- Cities he says no to in Easiest wins are saved in
  `skipped_search_cities` (Peoria already). Don't suggest pages for them.
- Job costs are entered by hand on Log Job Costs. The automatic fill
  (thirteenth list 2) was built 2026-12-20 and removed 2026-12-24: it left
  out crew who didn't run the timer and all drive time. Don't bring it
  back. The page only shows timer time and truck miles as a guide.
- Dates: "today" is `phoenixToday()` and a saved day is `phoenixDayOf()`
  (`lib/phoenixDate.ts`); show dates with `formatDateOnly`. UTC days are
  already tomorrow after 5pm here.
- The website doesn't show how many homes we've serviced in a city
  (2026-12-24). The photos show the work instead.
- Website photos are resized by our own `app/photo`, not Vercel (its free
  monthly limit broke the galleries on 2026-12-24). Keep it that way.
- Use `@/app/components/Link`, never `next/link` (eslint checks): it was
  loading 14 to 55 pages for every page opened and eating the Vercel CPU
  allowance. After changing `public/images`, run
  `node scripts/size-images.mjs`.
- When a page is rewritten for Google, add it to
  `app/site/pageUpdates.ts` so Easiest wins stops asking for it.
- Interested later, he will say when: voice notes on My Day, access info
  link, the CTO and Customer Experience items, anything needing the
  Anthropic key.

## Fresh ideas (CRM + website)

1. ~~**Capture inbound text replies.**~~ **Done.** A customer replying
   to a visit reminder/invoice text now gets logged and shown in
   Messages the same way an email reply already was, via a new Twilio
   inbound webhook.
2. ~~**Referral / lead-source tracking.**~~ **Done.** Not a full
   automated rewards program by design (Ryan's call — manual discounts
   so the terms can change any time without a rebuild). A "how did you
   hear about us?" field (Referral, Google, Instagram, Facebook, Word
   of Mouth, QR Code, Other) lives on the internal New Customer form
   and each customer's Property Profile — staff-only, never shown to
   the customer. Picking Referral links to the referring customer;
   picking QR Code picks from the real QR campaigns already tracked
   under Links & QR. Reporting is internal-only (Reports → Referral
   Sources): counts by source plus a top-referrers list.
3. ~~**Recurring-revenue dashboard.**~~ **Done.** An MRR-style view
   (Revenue → Recurring Revenue) — current MRR plus new/lost/net by
   month. Lost MRR tracks going forward only from a real cancellation
   timestamp (added when this shipped) rather than guessing at
   pre-existing churn.
4. ~~**Marketing site content/SEO buildout.**~~ **Done.** Added 62
   service x city combo pages (`/services/[service]/[city]`), sitewide
   breadcrumb navigation + BreadcrumbList schema, Service/LocalBusiness
   schema validated against Google's Rich Results Test, and self-updating
   `<lastmod>` dates in the sitemap.
5. ~~**Seasonal promo automation.**~~ **Done.** Marketing → Campaigns
   (manager+ only) — build a customer segment (recurring status, plan,
   city), write a message once, and send it yourself on email and/or
   text. Manual by design (Ryan's call — nothing runs on a schedule),
   reuses the same send functions Compose Email/Text already use.
6. ~~**Photo-based before/after gallery, sourced from your own visit
   photos.**~~ **Done.** Marketing → Photo Gallery — staff pick the best
   visit photos from customers who've checked "OK to feature photos" on
   their Property Profile; featured ones show up in a new "Real results
   from our customers" section on the homepage, alongside (not
   replacing) the existing hand-picked galleries.
7. ~~**Team performance dashboard.**~~ **Done.** Reports → Team
   Performance (manager+ only) — avg time per visit and tips per crew
   member, for reviews and scheduling decisions. Cost accuracy was
   dropped: there's no expected/budgeted cost per job anywhere in the
   app to measure against, so it would've had no real benchmark.
8. **Referral discount ledger.** Item 2's referral tracking records WHO
   referred whom, but not whether the manual discount you owe each side
   has actually been applied yet — a simple "credit owed / credit
   applied" log per customer would stop a promised discount from
   getting forgotten a few invoices later. *Not pursuing right now.*
9. ~~**Private feedback funnel before the public review ask.**~~
   **Skipped** — superseded by item 10's star rating on the receipt,
   which already gates on the rating itself rather than needing a
   separate private-feedback form.
10. ~~**Post-visit satisfaction rating.**~~ **Done.** The 5-star "Did we
    do a great job?" block already at the bottom of every invoice email
    is now clickable — each star links to a new public /rate/[token]
    page (same link token as Pay Now) with a confirm step before
    anything is recorded, so an email security scanner pre-fetching the
    link can't silently log a fake rating. Only a genuine 5-star
    continues on to the real Google review link (looked up fresh each
    time, so changing that URL later applies to old emails too); 1-4
    stays internal, alerts Ryan immediately by text and email, and also
    shows up in the daily digest's "Low invoice ratings" section as a
    backstop. Not wired into Customer Intelligence's churn-risk scoring
    yet — worth revisiting once there's enough rating history to be a
    meaningful signal.
11. **Equipment maintenance tracking.** The existing Equipment costing
    section tracks what equipment costs, not when it was last
    serviced — a simple maintenance-due list (e.g. "sprayer due for
    cleaning") would catch wear before it turns into a bigger repair or
    a bad clean. *Not pursuing right now.*
12. **Crew service-completion checklist — interested, design TBD.** A
    short per-visit-type checklist (e.g. brushed, rinsed, photo taken,
    gate secured) crew check off from My Day — keeps quality consistent
    across the team and gives you something concrete to point to if a
    customer ever disputes what was actually done.
13. **Team incentive/bonus calculator — interested, design TBD.**
    Builds on the Team Performance scorecard — turn visits/tips/avg
    time into a suggested bonus number for a pay period, so reviews
    aren't just "here's your data" but "here's what it's worth."
14. **Cash flow forecast.** Builds on the Recurring Revenue dashboard —
    layer in AR aging/expected collections for a near-term "what's
    actually coming in the next 30/60 days" view, not just MRR. *Not
    pursuing right now.*
15. **Warranty / re-clean tracking.** Flag and track visits that were
    free redo/warranty work separately from normal paid visits — a
    rising redo rate for a crew member or service type is worth knowing
    about before customers start mentioning it. *Not pursuing right
    now.*
16. **Auto-draft Google Business Profile posts.** Reuses item 6's photo
    curation — turn a freshly featured gallery photo into a drafted GBP
    post (you still review/publish it) instead of writing one from
    scratch.
17. ~~**Inbound calls, forwarded and logged like everything else.**~~
    **Done.** A new voice webhook
    (app/api/webhooks/twilio-voice/route.ts) replaces the quick TwiML
    Bin forward — set it as the Voice config's webhook (not the TwiML
    Bin) to switch over. An inbound call still forwards to Ryan's cell,
    but now also logs to that customer's Contact History (channel:
    "call") once the call ends, with the outcome (answered + duration,
    or missed + why) — same as texts and emails already do, so it shows
    up in the CRM timeline, not just on Ryan's phone. A call from a
    number that doesn't match any customer lands in the same "Unknown
    senders" review queue on Messages that unrecognized texts/emails
    already use (migration 075), instead of vanishing.
18. ~~**Native multi-line-item jobs.**~~ **Done.** Jobs can now carry a
    real ordered list of line items (name + price each) instead of one
    flat total — migration 077's `native_job_line_items` table,
    backfilled from the ~26 legacy Jobber jobs that already had more
    than one item snapshotted (migration 068). Manage Job and New Job
    both show a repeatable add/remove line-item editor in place of the
    old locked "(multiple line items — edit in Jobber)" message; My Day
    surfaces any extra item beyond the base service on a visit's card so
    the crew sees an add-on without opening the job; invoice creation
    already consumed job line items generically, so it started reflecting
    real multi-item native jobs with no changes needed there.
19. **Auto-flip Monthly Maintenance jobs to Full for the right months —
    interested, design TBD.** Some Monthly Maintenance Plan customers
    also get a periodic Full Cleaning layered on top — e.g. Kaleen
    Carter gets Full cleanings in March/June/September/December (a
    quarterly cadence) and regular Maintenance the other 8 months;
    others have a triannual Full cadence, others no Full at all. Ryan
    wants the system to automatically figure out, for each occurrence of
    a Monthly Maintenance Plan job, whether that month should be labeled
    "Maintenance - Monthly" or "Full - Monthly" — instead of tracking it
    by hand. Needs a look at how Full vs. Maintenance visits are
    actually modeled today (separate recurring jobs vs. a per-visit
    label) before this can be properly scoped.
