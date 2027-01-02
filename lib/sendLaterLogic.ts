// When a message can go out later, and whether it still should once its time
// comes. Pure, so it's tested; the sending is in lib/scheduledMessages.ts.
import { shortDay } from "@/lib/shortDay";

export type SendStatus = "waiting" | "sending" | "sent" | "held" | "failed" | "canceled";

const PHOENIX = "-07:00";
const addDays = (day: string, count: number): string => new Date(Date.parse(day) + count * 86_400_000).toISOString().slice(0, 10);
const phoenix = (iso: string): string => new Date(Date.parse(iso) - 7 * 3_600_000).toISOString();

// "2027-01-04T09:00", as a date and time box gives it, is Phoenix time.
export function fromPhoenixInput(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)) return null;
  const at = Date.parse(`${value}:00${PHOENIX}`);
  return Number.isNaN(at) ? null : new Date(at).toISOString();
}
export const toPhoenixInput = (iso: string): string => phoenix(iso).slice(0, 16);

// The one-tap choices: 9 in the morning today (if it isn't yet), tomorrow and
// Monday.
export function quickTimes(now: Date): { label: string; at: string }[] {
  const local = phoenix(now.toISOString());
  const today = local.slice(0, 10);
  const weekday = new Date(Date.parse(today)).getUTCDay();
  const toMonday = (8 - weekday) % 7 || 7;
  const nine = (day: string) => fromPhoenixInput(`${day}T09:00`)!;
  return [
    ...(Number(local.slice(11, 13)) < 9 ? [{ label: "This morning", at: nine(today) }] : []),
    { label: "Tomorrow", at: nine(addDays(today, 1)) },
    ...(toMonday > 1 ? [{ label: "Monday", at: nine(addDays(today, toMonday)) }] : []),
  ];
}

// "tomorrow, 9:00 AM", "Jan 12, 9:00 AM"
export function whenLabel(iso: string, now: Date): string {
  const local = phoenix(iso);
  const day = local.slice(0, 10);
  const today = phoenix(now.toISOString()).slice(0, 10);
  const hour = Number(local.slice(11, 13));
  const time = `${hour % 12 || 12}:${local.slice(14, 16)} ${hour < 12 ? "AM" : "PM"}`;
  const name = day === today ? "today" : day === addDays(today, 1) ? "tomorrow" : shortDay(day, today);
  return `${name}, ${time}`;
}

// Hours past its time after which nobody should get it without being asked
// about: 9 AM's text isn't for the middle of the night.
const TOO_LATE_HOURS = 3;

export function holdReason(message: { sendAt: string; createdAt: string; lastHeardAt: string | null }, now: Date): string | null {
  // Written and sent in one go has nothing to wait for.
  if (message.lastHeardAt && message.lastHeardAt > message.createdAt) return "They wrote back first";
  if (now.getTime() - Date.parse(message.sendAt) > TOO_LATE_HOURS * 3_600_000) return "It didn't go out on time";
  return null;
}
