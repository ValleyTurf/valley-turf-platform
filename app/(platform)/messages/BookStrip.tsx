"use client";

// What sending a text would put on the schedule: the day and time it says, the
// visit it's about, and who else is on that day.
import { useEffect, useState } from "react";
import type { Booking, BookingChoices } from "@/lib/bookFromText";
import { likeliest, overlapping, timeLabel, weekdayOf, type DayVisit, type TextBooking } from "@/lib/bookingText";
import { formatCurrencyPrecise } from "@/lib/format";
import { ONE_TIME_SERVICES } from "@/lib/serviceTitles";
import { shortDay } from "@/lib/shortDay";
import { visitsOn } from "./messageActions";

const INPUT = "rounded-lg border border-[#d9d4c6] bg-white px-2.5 py-1.5 text-sm outline-none focus:border-[#d4af37]";

// What was picked by hand; null goes with the likeliest one.
export type Picked = { visit: string | null; price: string | null };
export const NOTHING_PICKED: Picked = { visit: null, price: null };

const isNew = (key: string) => key.startsWith("new ");

function keyFor(choices: BookingChoices, found: TextBooking, picked: Picked): string {
  return picked.visit ?? likeliest(choices.options, found.day)?.id ?? `new ${choices.fresh.service}`;
}

// The booking to send along with the message.
export function toBooking(choices: BookingChoices, found: TextBooking, picked: Picked): Booking {
  const key = keyFor(choices, found, picked);
  const option = choices.options.find((choice) => choice.id === key);
  if (option) return { kind: option.kind, id: option.id, day: found.day, time: found.time, minutes: option.minutes };
  const price = Number(picked.price ?? choices.fresh.price ?? 0);
  return { kind: "new", service: key.slice(4), price: price > 0 ? price : null, day: found.day, time: found.time, minutes: choices.fresh.minutes };
}

export default function BookStrip({
  choices,
  found,
  picked,
  today,
  onPick,
}: {
  choices: BookingChoices;
  found: TextBooking;
  picked: Picked;
  today: string;
  onPick: (picked: Picked) => void;
}) {
  const [loaded, setLoaded] = useState<{ day: string; visits: DayVisit[] } | null>(null);
  const { day } = found;
  useEffect(() => {
    let latest = true;
    const timer = setTimeout(async () => {
      const visits = await visitsOn(day).catch(() => null);
      if (latest && visits) setLoaded({ day, visits });
    }, 250);
    return () => {
      latest = false;
      clearTimeout(timer);
    };
  }, [day]);

  const key = keyFor(choices, found, picked);
  const option = choices.options.find((choice) => choice.id === key);
  const minutes = option?.minutes ?? choices.fresh.minutes;
  const others = loaded?.day === day ? loaded.visits.filter((visit) => visit.id !== option?.id) : null;
  const clash = others ? overlapping(others, found.time, minutes) : [];
  const named = (visit: DayVisit) => `${visit.time ? timeLabel(visit.time) : "Any time"} ${visit.name}`;

  return (
    <div className="mt-2 rounded-xl border-[1.5px] border-[#d4af37] bg-[#fffdf5] px-3.5 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <b className="text-[15px]">
          {weekdayOf(day)}, {shortDay(day, today)}, {timeLabel(found.time)}
        </b>
        <select
          aria-label="What to book"
          value={key}
          onChange={(event) => onPick({ ...picked, visit: event.target.value })}
          className={`${INPUT} w-full min-w-0 sm:w-auto sm:max-w-full`}
        >
          {choices.options.map((choice) => (
            <option key={choice.id} value={choice.id}>
              {choice.day === null
                ? `Schedule the ${choice.service}, no date yet`
                : choice.day === day
                  ? `Set the time for that day's ${choice.service}`
                  : `Move the ${shortDay(choice.day, today)} ${choice.service} here`}
            </option>
          ))}
          {ONE_TIME_SERVICES.map((service) => (
            <option key={service} value={`new ${service}`}>
              New visit: {service}
            </option>
          ))}
        </select>
        {isNew(key) ? (
          <label className="flex items-center gap-1">
            $
            <input
              inputMode="decimal"
              aria-label="Price"
              placeholder="Price"
              value={picked.price ?? (choices.fresh.price === null ? "" : String(choices.fresh.price))}
              onChange={(event) => onPick({ ...picked, price: event.target.value.replace(/[^\d.]/g, "") })}
              className={`${INPUT} w-24`}
            />
          </label>
        ) : (
          option?.price != null && <span>{formatCurrencyPrecise(option.price)}</span>
        )}
      </div>
      {found.wrongWeekday && (
        <p className="mt-1.5 font-bold text-[#9a3412]">
          That day is a {weekdayOf(day)}, not a {found.wrongWeekday}. Check the message before you send it.
        </p>
      )}
      {clash.length > 0 && <p className="mt-1.5 font-bold text-[#9a3412]">Overlaps {clash.map(named).join(" and ")}.</p>}
      <p className="mt-1.5 text-[13px] text-[#6b705c]">
        {others === null
          ? "Checking that day..."
          : others.length > 0
            ? `Also that day: ${others.map(named).join(", ")}.`
            : "Nothing else on that day yet."}
      </p>
    </div>
  );
}
