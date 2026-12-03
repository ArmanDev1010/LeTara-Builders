import { BUSINESS } from "@/data/business";
import { findBestTime } from "@/data/projectDetails";
import { buildLeadText, e164 } from "@/lib/leads";
import { LA_TIMEZONE, addDays, groupByDay, laDayKey, laHour, laIso, laTime, laWeekday, parseDayKey } from "@/lib/laTime";

// Andranik runs his business on GoHighLevel (LeTara has its own sub-account,
// apart from Vista Pergolas'), so the website's leads go straight into it
// through its API (v2, "LeadConnector"). Since 12-01 (his spec) in two parts:
// the form's first three steps make the contact and a note (saveLead); the
// last, the scope, rewrites that note with all four steps and adds the
// opportunity and a private 15-minute callback reminder on his phone
// calendar (completeLead).
//
// Server-side secrets, from .env.local locally and the host's Environment
// Variables in production. Never hardcoded, and never NEXT_PUBLIC_:
//
//   GHL_TOKEN        a Private Integration token made in the LeTara
//                    sub-account (Settings → Private Integrations), with the
//                    scopes contacts.write, calendars.readonly,
//                    calendars/events.write, opportunities.readonly,
//                    opportunities.write and medias.write
//   GHL_LOCATION_ID  that sub-account's ID (in the dashboard's web address,
//                    after /location/)
//   GHL_CALENDAR_ID  the phone calendar the callback reminders go on
//   GHL_PIPELINE_ID  the pipeline a new lead goes in ("2 - Sales Pipeline")
//   GHL_STAGE_ID     its first stage ("Lead")
//
// `npm run ghl-check` lists the calendars, pipelines and stages, with their
// IDs, and tests the connection.

const API = "https://services.leadconnectorhq.com";
const TIMEOUT_MS = 8000;

// Each part of the API names the version it speaks.
const CONTACTS = "2021-07-28";
const CALENDARS = "2021-04-15";
const OPPORTUNITIES = "2021-07-28";
const MEDIAS = "2021-07-28";

// The tag a lead carries from its first part until its scope comes in, so a
// visitor who stopped before the last step can be found (and followed up).
export const UNFINISHED_TAG = "website form unfinished";

export const isGhlConfigured = () => Boolean(process.env.GHL_TOKEN && process.env.GHL_LOCATION_ID);
const isCalendarConfigured = () => isGhlConfigured() && Boolean(process.env.GHL_CALENDAR_ID);
const isPipelineConfigured = () => Boolean(process.env.GHL_PIPELINE_ID && process.env.GHL_STAGE_ID);

// One API call. Throws on anything but success; the error carries the status
// and GoHighLevel's message, never the token. `form` sends multipart (a file).
async function ghl(path, { method = "GET", version, query, body, form, timeout = TIMEOUT_MS } = {}) {
  const url = new URL(path, API);
  for (const [key, value] of Object.entries(query ?? {})) url.searchParams.set(key, value);
  const res = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${process.env.GHL_TOKEN}`,
      Version: version,
      Accept: "application/json",
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: form ?? (body ? JSON.stringify(body) : undefined),
    signal: AbortSignal.timeout(timeout),
    cache: "no-store",
  });
  const data = await res.json().catch(() => null);
  if (!res.ok) {
    const error = new Error(`GoHighLevel ${method} ${url.pathname} responded ${res.status}: ${JSON.stringify(data)?.slice(0, 300)}`);
    error.status = res.status;
    throw error;
  }
  return data;
}

// The phone calendar's open times over the next `days` days (31 at most in
// one call), sorted into Los Angeles days: { "2026-12-03": [slot, …] }.
// GoHighLevel applies the calendar's own settings (open hours, buffers, what's
// already on it, blocked times included).
async function getFreeSlots(days = 14) {
  const now = Date.now();
  const result = await ghl(`/calendars/${process.env.GHL_CALENDAR_ID}/free-slots`, {
    version: CALENDARS,
    query: { startDate: now, endDate: now + days * 864e5, timezone: LA_TIMEZONE },
  });
  // { "2026-12-03": { slots: [...] }, …, traceId: "…" }
  const slots = Object.values(result ?? {}).flatMap((day) => (Array.isArray(day?.slots) ? day.slots : []));
  return groupByDay(slots);
}

// Finds the contact by phone or email, or makes a new one, and returns its
// ID. The address goes in GoHighLevel's own fields (the street and suite are
// optional); the state is California (the form takes California ZIP codes
// only). Tags are added separately: on an upsert they'd replace the
// contact's existing tags.
async function upsertContact({ name, phone, mail, street, suite, city, zip }) {
  const [firstName, ...rest] = name.split(" ");
  const data = await ghl("/contacts/upsert", {
    method: "POST",
    version: CONTACTS,
    body: {
      locationId: process.env.GHL_LOCATION_ID,
      name,
      firstName,
      lastName: rest.join(" ") || undefined,
      phone: e164(phone),
      email: mail,
      address1: [street, suite].filter(Boolean).join(", ") || undefined,
      city,
      state: "CA",
      postalCode: zip,
      country: "US",
      source: `${BUSINESS.name} website`,
    },
  });
  const id = data?.contact?.id;
  if (!id) throw new Error(`GoHighLevel upsert returned no contact: ${JSON.stringify(data)?.slice(0, 300)}`);
  return id;
}

// A note on the contact; returns its ID. Throws if it didn't go in.
async function addNote(contactId, text) {
  const data = await ghl(`/contacts/${contactId}/notes`, { method: "POST", version: CONTACTS, body: { body: text } });
  return data?.note?.id ?? null;
}

// Rewrites a note in place, or adds a new one if there's no note to rewrite
// (or rewriting it failed). Throws only if neither worked.
async function writeNote(contactId, noteId, text) {
  if (noteId) {
    try {
      await ghl(`/contacts/${contactId}/notes/${noteId}`, { method: "PUT", version: CONTACTS, body: { body: text } });
      return;
    } catch (error) {
      console.error("GoHighLevel note update failed, adding a new one:", error);
    }
  }
  await addNote(contactId, text);
}

const addTags = (contactId, tags) => ghl(`/contacts/${contactId}/tags`, { method: "POST", version: CONTACTS, body: { tags } });
const removeTags = (contactId, tags) => ghl(`/contacts/${contactId}/tags`, { method: "DELETE", version: CONTACTS, body: { tags } });

// Puts the lead in Andranik's sales pipeline, in its first stage, named
// "[Name] · [Project type]" (his spec, 12-01). If this contact already has an
// open opportunity in that very stage (the same visitor sending the form
// twice), that one stands and no second is made. He keeps lost deals in a
// "Lost" stage still marked open, so an older deal doesn't count: a returning
// client gets a new lead. Never throws: a missing opportunity doesn't stop
// the lead.
async function addOpportunity(contactId, { name, service }) {
  if (!isPipelineConfigured()) return false;
  const { GHL_PIPELINE_ID: pipelineId, GHL_STAGE_ID: stageId, GHL_LOCATION_ID: locationId } = process.env;
  try {
    const found = await ghl("/opportunities/search", {
      version: OPPORTUNITIES,
      query: { location_id: locationId, contact_id: contactId, pipeline_id: pipelineId, pipeline_stage_id: stageId, status: "open" },
    });
    if (found?.opportunities?.some((o) => o.pipelineStageId === stageId)) return true;
    await ghl("/opportunities/", {
      method: "POST",
      version: OPPORTUNITIES,
      body: {
        locationId,
        pipelineId,
        pipelineStageId: stageId,
        contactId,
        name: `${name} · ${service || "Website request"}`,
        status: "open",
        source: `${BUSINESS.name} website`,
      },
    });
    return true;
  } catch (error) {
    console.error("GoHighLevel opportunity failed:", error);
    return false;
  }
}

// ── The callback reminder ─────────────────────────────────────────────────

// How soon a reminder may start, and how long it is (his spec: 15 minutes).
const LEAD_TIME_MS = 10 * 60 * 1000;
const REMINDER_MS = 15 * 60 * 1000;

// The next weekday's (or today's, if it's still early enough) `hour` in Los
// Angeles, at least `earliest`: the fallback when the calendar can't be read.
function nextWeekdayAt(hour, earliest) {
  let key = laDayKey();
  for (let i = 0; i < 14; i++, key = addDays(key, 1)) {
    const at = laTime(...parseDayKey(key), hour);
    const weekday = laWeekday(at);
    if (weekday >= 1 && weekday <= 5 && at.getTime() >= earliest) return laIso(at);
  }
  return null;
}

// When to put the reminder (his spec, 12-01): the next open time on the
// phone calendar that falls in the visitor's "best time" window (Los Angeles
// time); with "Anytime" or no answer, the next open time at all. The
// calendar is open on weekdays 8 to 5, so the evening window has no open
// times: then it's the window's start (5 p.m.) on the next day the calendar
// is open. If the calendar can't be read, a weekday at the window's start
// (9 a.m. for "Anytime").
async function callbackTime(bestTime) {
  const window = findBestTime(bestTime);
  const from = window?.from ?? null;
  const earliest = Date.now() + LEAD_TIME_MS;
  let days;
  try {
    days = await getFreeSlots();
  } catch (error) {
    console.error("GoHighLevel free slots failed:", error);
    return nextWeekdayAt(from ?? 9, earliest);
  }
  const open = Object.values(days)
    .flat()
    .filter((slot) => new Date(slot).getTime() >= earliest);
  if (from === null) return open[0] ?? nextWeekdayAt(9, earliest);
  const fits = open.find((slot) => {
    const hour = laHour(slot);
    return hour >= window.from && hour < window.to;
  });
  if (fits) return fits;
  // nothing open in the window: its start, on a day the calendar is open
  for (const key of Object.keys(days).sort()) {
    const at = laTime(...parseDayKey(key), from);
    if (at.getTime() >= earliest) return laIso(at);
  }
  return nextWeekdayAt(from, earliest);
}

// The lead's page in GoHighLevel (the contact), for the reminder's link.
// GHL_APP_URL can name a white-label domain; app.gohighlevel.com opens any
// account.
const leadLink = (contactId) =>
  `${(process.env.GHL_APP_URL || "https://app.gohighlevel.com").replace(/\/$/, "")}/v2/location/${process.env.GHL_LOCATION_ID}/contacts/detail/${contactId}`;

// Whom the reminder is assigned to: the phone calendar's own team member
// (Andranik). An appointment booked at a time of our choosing must name one
// (12-03, the live test: "A team member needs to be selected"). Read from the
// calendar once and kept; asked again after a failure.
let owner;
function calendarOwner() {
  owner ??= ghl(`/calendars/${process.env.GHL_CALENDAR_ID}`, { version: CALENDARS })
    .then(({ calendar }) => {
      const members = calendar?.teamMembers ?? [];
      const userId = (members.find((m) => m.isPrimary) ?? members.find((m) => m.selected) ?? members[0])?.userId;
      if (!userId) throw new Error("The phone calendar has no team member");
      return userId;
    })
    .catch((error) => {
      owner = undefined;
      throw error;
    });
  return owner;
}

// The private callback reminder on Andranik's phone calendar (his spec,
// 12-01): an appointment, "Lead callback · [Name] · [Project type]", 15
// minutes, with what he needs for the call and a link to the lead in its
// description. Kept from the customer: `toNotify: false` runs none of the
// calendar's automations (no confirmation or reminder to them), and the
// calendar's Google invitation emails were turned off on 12-03 (they were
// on), so no invite goes out. An appointment is always tied to its contact
// in GoHighLevel, which is how it opens the lead there too. Booked at the
// picked time even outside the calendar's hours (the evening window).
// Returns the reminder's start, or false if it couldn't be made. Never
// throws: the lead goes in either way.
async function addCallback({ contactId, name, phone, service, address, bestTime }) {
  if (!isCalendarConfigured()) return false;
  try {
    const [start, assignedUserId] = await Promise.all([callbackTime(bestTime), calendarOwner()]);
    if (!start) return false;
    const details = [
      `Call ${name} at ${phone}.`,
      `Project: ${service || "Not sure yet"}, ${address}`,
      `Best time: ${bestTime || "No preference"}`,
      `Lead in GoHighLevel: ${leadLink(contactId)}`,
    ].join("\n");
    const appointment = await ghl("/calendars/events/appointments", {
      method: "POST",
      version: CALENDARS,
      body: {
        calendarId: process.env.GHL_CALENDAR_ID,
        locationId: process.env.GHL_LOCATION_ID,
        contactId,
        assignedUserId,
        startTime: start,
        endTime: laIso(new Date(new Date(start).getTime() + REMINDER_MS)),
        title: `Lead callback · ${name} · ${service || "Website request"}`,
        description: details,
        appointmentStatus: "confirmed",
        meetingLocationType: "custom",
        address: `Call ${phone}`,
        overrideLocationConfig: true,
        toNotify: false,
        ignoreFreeSlotValidation: true,
        ignoreDateRange: true,
      },
    });
    // The same lines as a note on the appointment too: GoHighLevel's API
    // never reads a description back, so this is the copy we know shows
    // (checked 12-03). A note that fails doesn't undo the reminder.
    if (appointment?.id) {
      await ghl(`/calendars/appointments/${appointment.id}/notes`, {
        method: "POST",
        version: CALENDARS,
        body: { body: details },
      }).catch((error) => console.error("GoHighLevel reminder note failed:", error));
    }
    return start;
  } catch (error) {
    console.error("GoHighLevel callback reminder failed:", error);
    return false;
  }
}

// ── Files ─────────────────────────────────────────────────────────────────

// A file the visitor attached, into the sub-account's media storage, named
// after the lead so Andranik can find it there too. Returns its address,
// which goes in the lead's note. Throws if it didn't go in.
export async function uploadFile(file, { name }) {
  const form = new FormData();
  form.append("file", file, file.name);
  form.append("hosted", "false");
  form.append("name", `${name} - ${file.name}`.slice(0, 120));
  const data = await ghl("/medias/upload-file", { method: "POST", version: MEDIAS, form, timeout: 30000 });
  if (!data?.url) throw new Error(`GoHighLevel upload returned no address: ${JSON.stringify(data)?.slice(0, 300)}`);
  return data.url;
}

// ── The two parts of a request ────────────────────────────────────────────

// Tags Andranik can filter by or start workflows from.
const firstTags = ({ service, smsConsentAt }) =>
  ["website lead", service && `project: ${service.toLowerCase()}`, smsConsentAt && "sms opt-in", UNFINISHED_TAG].filter(Boolean);

// The first part (the contact step's Continue): the contact, then a note
// with the first three steps and the tags. If the contact can't be made this
// throws, and the API route falls back to email; `incomplete` means the note
// or tags didn't go in, so the route emails the request as well. The
// contact's and the note's IDs come back for the second part (lib/leadRef).
export async function saveLead(lead) {
  const contactId = await upsertContact(lead);
  const [note, tags] = await Promise.allSettled([addNote(contactId, buildLeadText(lead)), addTags(contactId, firstTags(lead))]);
  [note, tags].filter((r) => r.status === "rejected").forEach((r) => console.error("GoHighLevel note/tags failed:", r.reason));
  return {
    contactId,
    noteId: note.status === "fulfilled" ? note.value : null,
    incomplete: note.status === "rejected" || tags.status === "rejected",
  };
}

// The second part ("Send Project Details"): the opportunity and the callback
// reminder, then the same note rewritten with all four steps (and when the
// callback is), and the tags brought up to date. Throws only if the note
// couldn't be written at all (the route then emails the request).
export async function completeLead(lead, scope) {
  const { contactId, noteId } = lead;
  const [, callback] = await Promise.all([addOpportunity(contactId, lead), addCallback(lead)]);
  await writeNote(contactId, noteId, buildLeadText(lead, { scope, callback }));
  const tags = [callback && "callback scheduled", scope.files?.length && "files attached"].filter(Boolean);
  await Promise.allSettled([
    removeTags(contactId, [UNFINISHED_TAG]),
    tags.length ? addTags(contactId, tags) : null,
  ]).then((results) => results.filter((r) => r.status === "rejected").forEach((r) => console.error("GoHighLevel tags failed:", r.reason)));
  return { callback };
}
