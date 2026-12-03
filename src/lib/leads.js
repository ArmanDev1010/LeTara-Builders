import { BUSINESS } from "@/data/business";
import { answerLines } from "@/data/projectDetails";
import { laSentence } from "@/lib/laTime";

// On since 11-24: requests go to Andranik's GoHighLevel (lib/ghl.js), and by
// email when that fails. Off, a request is checked as usual, then logged to
// the server's console instead of sent anywhere, and the visitor sees the
// thank-you.
export const DELIVER = true;

// "(818) 555-0123" -> "+18185550123"
export const e164 = (phone) => `+1${String(phone ?? "").replace(/\D/g, "").slice(-10)}`;

const collapse = (value) => String(value ?? "").replace(/\s+/g, " ").trim();

// "Label: value", or null when there's nothing to show so the line is dropped.
const line = (label, value) => {
  const text = collapse(value);
  return text ? `${label}: ${text}` : null;
};

// The property as one line: "12345 Main St, Unit 2, Van Nuys, CA 91401", or
// the city and ZIP alone (the street is optional since 12-01).
export const addressLine = ({ street, suite, city, zip }) =>
  [street, suite, `${city}, CA ${zip}`].map(collapse).filter(Boolean).join(", ");

// What happened with the callback reminder: on the calendar (its time), not
// (false), or nothing tried (undefined: delivery off, or the email fallback).
function callbackLine(callback) {
  if (callback) return `Callback reminder: ${laSentence(callback)} PT, 15 minutes on the phone calendar`;
  if (callback === false) return "Callback reminder: couldn't be added to the calendar. Call them in their window.";
  return null;
}

// The request as plain text, its four steps in order (Project Type,
// Location, Contact, Scope): the note on the contact in GoHighLevel, the
// email when that fails, and what's logged while delivery is off. Before the
// scope is sent (`scope` null) the note says it's still to come; once it is,
// the same note is rewritten whole, so the lead's record holds all four
// steps in one place (Andranik, 12-01). The texts line is the record of
// whether this lead agreed to texts on the website, and when.
//
// `lead`: { name, phone, mail, smsConsentAt, bestTime, service, address }
// `scope`: { description, answers, files: [{ name, url }], failed: [name] }
export function buildLeadText(lead, { scope = null, callback } = {}) {
  const { name, phone, mail, smsConsentAt, bestTime, service, address } = lead;
  const head = [
    `New ${BUSINESS.name} website request`,
    "",
    line("Project type", service),
    line("Location", address),
    "",
    line("Name", name),
    line("Phone", phone),
    line("Best time to call", bestTime || "No preference"),
    smsConsentAt
      ? `Texts: OK, opted in on the website ${smsConsentAt}`
      : "Texts: not opted in on the website, ask before texting",
    line("Email", mail),
    "",
  ];
  if (!scope) {
    return [...head, "Scope: not sent yet. They may still be filling it in; if it doesn't come, call them."]
      .filter((l) => l !== null)
      .join("\n");
  }
  const { description, answers, files = [], failed = [] } = scope;
  return [
    ...head,
    line("About the project", description),
    ...answerLines(service, answers),
    files.length ? ["Files they attached:", ...files.map((f) => `- ${f.name}: ${f.url}`)].join("\n") : null,
    failed.length ? `Files that didn't come through (ask them to send these): ${failed.join(", ")}` : null,
    callbackLine(callback),
  ]
    .filter((l) => l !== null)
    .join("\n");
}
