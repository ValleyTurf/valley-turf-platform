// Reads the day and time out of a text like "We will see you on Saturday the
// 9th at 8 AM", so sending it can put the visit on the schedule (Ryan,
// 2027-01-02). Days are "YYYY-MM-DD" in Phoenix, times "HH:MM". Pure, so it's
// tested.

export type TextBooking = {
  day: string;
  time: string;
  // The weekday written, when it isn't the one that date falls on.
  wrongWeekday: string | null;
  // "Can we come by Sunday at 9?" is asking, not telling.
  asking: boolean;
};

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
// Short ones only with a capital: "the sun" and "sat" aren't days.
const WEEKDAY = /\b([Nn]ext\s+)?((?:[Ss]un|[Mm]on|[Tt]ues|[Ww]ednes|[Tt]hurs|[Ff]ri|[Ss]atur)day|Sun|Mon|Tues?|Wed|Thu(?:rs?)?|Fri|Sat)\b/;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const MONTH_DAY =
  /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b/i;
const MERIDIEM = "(a\\.?m\\b\\.?|p\\.?m\\b\\.?)";
const RANGE = new RegExp(`\\b(\\d{1,2})(?::([0-5]\\d))?\\s*${MERIDIEM}?\\s*(?:-|to|or|and)\\s*(\\d{1,2})(?::([0-5]\\d))?\\s*${MERIDIEM}`, "i");
const ONE_TIME = new RegExp(`\\b(\\d{1,2})(?::([0-5]\\d))?\\s*${MERIDIEM}`, "i");
// "at 8" or "around 8:30", with no AM or PM.
const BARE_TIME = /\b(?:at|around|by|@)\s*(\d{1,2})(?::([0-5]\d))?(?![\d/]|\s*(?:st|nd|rd|th|months?|weeks?|days?|hours?|minutes?|mins?)\b)/i;

const addDays = (day: string, count: number): string => new Date(Date.parse(day) + count * 86_400_000).toISOString().slice(0, 10);
export const weekdayOf = (day: string): string => WEEKDAYS[new Date(Date.parse(day)).getUTCDay()];

function realDay(year: number, month: number, date: number): string | null {
  const made = new Date(Date.UTC(year, month, date));
  return made.getUTCMonth() === ((month % 12) + 12) % 12 && made.getUTCDate() === date ? made.toISOString().slice(0, 10) : null;
}

function clock(hour: number, minute: string | undefined, half: string | undefined): string | null {
  if (hour < 1 || hour > 12) return null;
  // Nobody cleans turf at 8 at night: 7 to 11 is morning, 12 to 6 afternoon.
  const pm = half ? /^p/i.test(half) : hour === 12 || hour < 7;
  return `${String((hour % 12) + (pm ? 12 : 0)).padStart(2, "0")}:${minute ?? "00"}`;
}

function findTime(text: string): string | null {
  const range = text.match(RANGE);
  if (range) {
    const [, from, fromMinute, fromHalf, to, , toHalf] = range;
    // "11 to 1 PM" starts in the morning.
    const half = fromHalf ?? (Number(from) !== 12 && Number(from) > Number(to) ? "am" : toHalf);
    return clock(Number(from), fromMinute, half);
  }
  if (/\bnoon\b/i.test(text)) return "12:00";
  const found = text.match(ONE_TIME) ?? text.match(BARE_TIME);
  return found ? clock(Number(found[1]), found[2], found[3]) : null;
}

function findDay(text: string, today: string): string | null {
  const [year, month] = today.split("-").map(Number);
  const coming = (m: number, date: number) => {
    const day = realDay(year, m, date);
    return day && day < today ? realDay(year + 1, m, date) : day;
  };

  const named = text.match(MONTH_DAY);
  if (named) return coming(MONTHS.indexOf(named[1].slice(0, 3).toLowerCase()), Number(named[2]));
  const slashes = text.match(/\b(\d{1,2})\/(\d{1,2})(?:\/\d{2,4})?\b/);
  if (slashes && Number(slashes[1]) <= 12) return coming(Number(slashes[1]) - 1, Number(slashes[2]));

  const ordinal = text.match(/\b(\d{1,2})(?:st|nd|rd|th)\b/i);
  if (ordinal) {
    for (let ahead = 0; ahead < 3; ahead++) {
      const day = realDay(year, month - 1 + ahead, Number(ordinal[1]));
      if (day && day >= today) return day;
    }
    return null;
  }

  if (/\btomorrow\b/i.test(text)) return addDays(today, 1);
  if (/\btoday\b/i.test(text)) return today;
  const weekday = text.match(WEEKDAY);
  if (!weekday) return null;
  const wanted = WEEKDAYS.findIndex((name) => name.slice(0, 3).toLowerCase() === weekday[2].slice(0, 3).toLowerCase());
  const now = new Date(Date.parse(today)).getUTCDay();
  const ahead = (wanted - now + 7) % 7 || 7;
  // "Next Friday" on a Monday is the one in the week after this one.
  return addDays(today, weekday[1] && wanted > now ? ahead + 7 : ahead);
}

export function findBooking(text: string, today: string): TextBooking | null {
  // A phone number or a link isn't a day or a time.
  const clean = text.replace(/https?:\/\/\S+/g, " ").replace(/\(?\d{3}\)?[-. ]\d{3}[-. ]\d{4}/g, " ");
  const time = findTime(clean);
  const day = time && findDay(clean, today);
  if (!time || !day) return null;
  const weekday = clean.match(WEEKDAY);
  const written = weekday && WEEKDAYS.find((name) => name.slice(0, 3).toLowerCase() === weekday[2].slice(0, 3).toLowerCase());
  return {
    day,
    time,
    wrongWeekday: written && written !== weekdayOf(day) ? written : null,
    asking: clean.includes("?") || /\blet (me|us) know if\b/i.test(clean) || new RegExp(`\\d\\s*${MERIDIEM}?\\s*or\\s*\\d`, "i").test(clean),
  };
}

export type DayVisit = { id: string; name: string; service: string; time: string | null; minutes: number };

const minuteOf = (time: string): number => Number(time.slice(0, 2)) * 60 + Number(time.slice(3, 5));

// Visits already at that time.
export function overlapping(visits: DayVisit[], time: string, minutes: number): DayVisit[] {
  const start = minuteOf(time);
  return visits.filter((visit) => visit.time && start < minuteOf(visit.time) + visit.minutes && start + minutes > minuteOf(visit.time));
}

// "08:30" as "8:30 AM".
export function timeLabel(time: string): string {
  const [hour, minute] = time.split(":").map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "AM" : "PM"}`;
}

// What can be put on that day: a job waiting for a date, a visit already
// coming, or a new one.
export type Bookable = {
  kind: "job" | "visit";
  id: string;
  service: string;
  // null for a job with no date yet.
  day: string | null;
  time: string | null;
  minutes: number;
  price: number | null;
};

// Which one the text is most likely about. Null is a new visit.
export function likeliest(options: Bookable[], day: string): Bookable | null {
  const waiting = options.find((option) => option.day === null);
  const away = (option: Bookable) => Math.abs(Date.parse(option.day!) - Date.parse(day)) / 86_400_000;
  const near = options.filter((option) => option.day !== null).sort((a, b) => away(a) - away(b))[0];
  if (near && away(near) === 0) return near;
  return waiting ?? (near && away(near) <= 45 ? near : null);
}

export const alreadyBooked = (options: Bookable[], booking: { day: string; time: string }): boolean =>
  options.some((option) => option.day === booking.day && option.time === booking.time);
