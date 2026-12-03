// Los Angeles time, for the callback reminder the website puts on Andranik's
// phone calendar (lib/ghl.js) and for the times written in a lead's note.
// They're always Los Angeles (Pacific) time, wherever the visitor is.
// Server-side only in use, but nothing here may touch server-only code.
//
// A slot is an ISO time written in Los Angeles time with its offset, e.g.
// "2026-11-12T10:00:00-08:00", which is how GoHighLevel writes them. A day is
// a "YYYY-MM-DD" key in Los Angeles.

export const LA_TIMEZONE = "America/Los_Angeles";

const pad = (n) => String(n).padStart(2, "0");
export const dayKey = (year, month, day) => `${year}-${pad(month)}-${pad(day)}`;
export const parseDayKey = (key) => key.split("-").map(Number); // [year, month, day]

const PARTS = new Intl.DateTimeFormat("en-US", {
  timeZone: LA_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  weekday: "short",
  hourCycle: "h23",
});

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// The wall-clock date and time in Los Angeles at `date` (weekday 0 = Sunday).
function laParts(date) {
  const parts = PARTS.formatToParts(date);
  const p = Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]));
  const weekday = WEEKDAYS.indexOf(parts.find((part) => part.type === "weekday")?.value);
  return { year: p.year, month: p.month, day: p.day, hour: p.hour, minute: p.minute, weekday };
}

// How far Los Angeles' clock is from UTC at `ms`, in ms (negative: behind).
function laOffset(ms) {
  const p = laParts(new Date(ms));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Math.floor(ms / 60000) * 60000;
}

// The day key in Los Angeles at `date` (today, by default).
export function laDayKey(date = new Date()) {
  const p = laParts(date);
  return dayKey(p.year, p.month, p.day);
}

// The hour (0–23) and the weekday (0 = Sunday) in Los Angeles at a slot.
export const laHour = (slot) => laParts(new Date(slot)).hour;
export const laWeekday = (date) => laParts(date).weekday;

// The moment it's `hour`:`minute` on that day in Los Angeles. The offset is
// checked again at the answer, for days when the clocks change.
export function laTime(year, month, day, hour = 0, minute = 0) {
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  let ms = wall - laOffset(wall);
  ms = wall - laOffset(ms);
  return new Date(ms);
}

// `date` written as a slot: Los Angeles time with its offset.
export function laIso(date) {
  const p = laParts(date);
  const offset = Math.round(laOffset(date.getTime()) / 60000);
  const sign = offset < 0 ? "-" : "+";
  const abs = Math.abs(offset);
  return `${dayKey(p.year, p.month, p.day)}T${pad(p.hour)}:${pad(p.minute)}:00${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`;
}

// The day key `n` days after `key`.
export function addDays(key, n) {
  const [year, month, day] = parseDayKey(key);
  const date = new Date(Date.UTC(year, month - 1, day + n, 12));
  return dayKey(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
}

// Slots sorted into Los Angeles days: { "2026-11-12": [slot, …] }, each
// rewritten in Los Angeles time, so the same moment is always the same
// string (and listed once).
export function groupByDay(slots) {
  const unique = [...new Set(slots.map((slot) => laIso(new Date(slot))))].sort(
    (a, b) => new Date(a) - new Date(b),
  );
  const days = {};
  for (const slot of unique) (days[slot.slice(0, 10)] ??= []).push(slot);
  return days;
}

// "Thursday, December 3 at 9:00 AM", for the lead's note. (Some engines put
// a narrow no-break space before AM/PM; plain spaces read the same
// everywhere, including the note and the email.)
const SENTENCE_DAY = new Intl.DateTimeFormat("en-US", { timeZone: LA_TIMEZONE, weekday: "long", month: "long", day: "numeric" });
const SENTENCE_TIME = new Intl.DateTimeFormat("en-US", { timeZone: LA_TIMEZONE, hour: "numeric", minute: "2-digit" });
const clean = (text) => text.replace(/[  ]/g, " ");
export const laSentence = (slot) =>
  `${clean(SENTENCE_DAY.format(new Date(slot)))} at ${clean(SENTENCE_TIME.format(new Date(slot)))}`;
