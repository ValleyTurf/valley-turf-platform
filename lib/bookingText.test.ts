import { describe, expect, it } from "vitest";
import { alreadyBooked, findBooking, likeliest, overlapping, timeLabel, type Bookable } from "@/lib/bookingText";

// A Saturday.
const today = "2027-01-02";
const at = (text: string, day = today) => {
  const found = findBooking(text, day);
  return found && `${found.day} ${found.time}`;
};

describe("reading a booking out of a text", () => {
  it("knows the ways Ryan writes them", () => {
    expect(at("We will see you on Saturday the 9th at 8AM.")).toBe("2027-01-09 08:00");
    expect(at("That works for us, I have you down for the 9th at 10am.")).toBe("2027-01-09 10:00");
    expect(at("See you tomorrow at 8:30")).toBe("2027-01-03 08:30");
    expect(at("You're set for Jan 14 at 1:15 pm")).toBe("2027-01-14 13:15");
    expect(at("Booked for 1/14, 9 a.m.")).toBe("2027-01-14 09:00");
    expect(at("We can do Wednesday at noon")).toBe("2027-01-06 12:00");
    expect(at("See you Sunday around 2")).toBe("2027-01-03 14:00");
    expect(at("Sat 1/9 @ 7:45am works")).toBe("2027-01-09 07:45");
    expect(at("see you february 3rd at 8")).toBe("2027-02-03 08:00");
  });
  it("takes the start of a range", () => {
    expect(at("We'll be there Friday between 8 and 9 AM")).toBe("2027-01-08 08:00");
    expect(at("Friday 11-1 PM")).toBe("2027-01-08 11:00");
    expect(at("Friday 12 to 1 PM")).toBe("2027-01-08 12:00");
  });
  it("goes to the next month or year when the day has passed", () => {
    expect(at("the 5th at 9am", "2027-01-28")).toBe("2027-02-05 09:00");
    expect(at("the 31st at 9am", "2027-02-10")).toBe("2027-03-31 09:00");
    expect(at("Jan 4 at 9am", "2026-12-30")).toBe("2027-01-04 09:00");
  });
  it("a weekday is the next one, never today", () => {
    expect(at("Saturday at 9am")).toBe("2027-01-09 09:00");
    expect(at("next Friday at 9am", "2027-01-04")).toBe("2027-01-15 09:00");
  });
  it("needs both a day and a time", () => {
    expect(at("It has been a little over 6 months since we last cleaned your turf. Were you ready for your next turf cleaning?")).toBeNull();
    expect(at("We can come by next week")).toBeNull();
    expect(at("See you on the 9th")).toBeNull();
    expect(at("It took 2 hours on Friday")).toBeNull();
    expect(at("Call me at (480) 331-4596 Friday")).toBeNull();
    expect(at("The sun is out at 9am, in March")).toBeNull();
    expect(at("We sat down at 9am")).toBeNull();
  });
  it("says when the weekday and date don't match", () => {
    expect(findBooking("See you Friday the 9th at 8 AM", today)?.wrongWeekday).toBe("Friday");
    expect(findBooking("See you Saturday the 9th at 8 AM", today)?.wrongWeekday).toBeNull();
  });
  it("can tell asking from telling", () => {
    const ask = "Can we come by on Sunday the 3rd for your turf cleaning? We would swing by around 8:30 or 9 AM. Let me know if that works.";
    expect(findBooking(ask, today)).toEqual({ day: "2027-01-03", time: "08:30", wrongWeekday: null, asking: true });
    expect(findBooking("See you Saturday the 9th at 8 AM", today)?.asking).toBe(false);
  });
});

describe("what it would book", () => {
  const visit = (day: string | null, time: string | null = null): Bookable => ({
    kind: day ? "visit" : "job",
    id: `${day}`,
    service: "Quarterly Full Cleaning",
    day,
    time,
    minutes: 60,
    price: 200,
  });
  it("moves the visit they have coming, if it's anywhere near", () => {
    expect(likeliest([visit("2027-01-14"), visit("2027-04-14")], "2027-01-09")?.id).toBe("2027-01-14");
    expect(likeliest([visit("2027-04-14")], "2027-01-09")).toBeNull();
    expect(likeliest([], "2027-01-09")).toBeNull();
  });
  it("schedules a job that has no date first, unless they're already on that day", () => {
    expect(likeliest([visit(null), visit("2027-01-14")], "2027-01-09")?.kind).toBe("job");
    expect(likeliest([visit(null), visit("2027-01-09")], "2027-01-09")?.kind).toBe("visit");
  });
  it("knows when it's already on the schedule", () => {
    expect(alreadyBooked([visit("2027-01-09", "10:00")], { day: "2027-01-09", time: "10:00" })).toBe(true);
    expect(alreadyBooked([visit("2027-01-09")], { day: "2027-01-09", time: "10:00" })).toBe(false);
  });
  it("finds who is already at that time", () => {
    const day = [
      { id: "a", name: "A", service: "x", time: "08:15", minutes: 90 },
      { id: "b", name: "B", service: "x", time: "10:00", minutes: 90 },
      { id: "c", name: "C", service: "x", time: null, minutes: 60 },
    ];
    expect(overlapping(day, "08:00", 60).map((visit) => visit.id)).toEqual(["a"]);
    expect(overlapping(day, "09:45", 15)).toEqual([]);
  });
  it("writes times the way people do", () => {
    expect(["08:00", "12:30", "00:05", "16:45"].map(timeLabel)).toEqual(["8:00 AM", "12:30 PM", "12:05 AM", "4:45 PM"]);
  });
});
