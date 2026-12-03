import { NextResponse } from "next/server";
import { findBestTime } from "@/data/projectDetails";
import { EMAIL_PATTERN, ZIP_PATTERN, isCaliforniaZip } from "@/lib/fields";
import { isGhlConfigured, saveLead } from "@/lib/ghl";
import { createLeadRef } from "@/lib/leadRef";
import { DELIVER, addressLine, buildLeadText } from "@/lib/leads";
import { emailConfigured, sendOfficeEmail } from "@/lib/mail";

// The time the visitor opted in to texts, in the office's time zone. The lead
// carries it as the record of consent (see SmsConsent).
const consentTimestamp = () =>
  `${new Date().toLocaleString("en-US", {
    timeZone: "America/Los_Angeles",
    dateStyle: "medium",
    timeStyle: "short",
  })} PT`;

const leadEmail = (lead) =>
  sendOfficeEmail({
    subject: `Website request — ${lead.name} (scope to follow)`,
    heading: "You've received a new request",
    text: buildLeadText(lead),
    replyTo: lead.mail,
  });

// The first part of the project request, sent by the contact step's Continue
// (Andranik, 12-01: the first three steps are saved before the scope, so the
// lead is there even if the visitor stops). The reply is { success, ref }:
// `ref` lets the scope step complete this lead and attach files to it
// (lib/leadRef, ./scope and ./files).
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const { phone, smsConsent, lt_check } = body;
  // the answers as text of a sane length, whatever was sent; `name` and the
  // address are tidied once here, for the contact and the note
  const text = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const name = text(body.name, 120);
  const mail = text(body.mail, 200);
  const street = text(body.street, 200);
  const suite = text(body.suite, 60);
  const city = text(body.city, 100);
  const zip = text(body.zip, 10);
  const service = text(body.service, 80);
  const bestTime = findBestTime(body.bestTime)?.value ?? "";
  const smsConsentAt = smsConsent === true ? consentTimestamp() : null;

  // No CAPTCHA, so light spam checks instead: `lt_check` is a field people
  // never see. Only a bot fills it, and it's told the send worked so it
  // doesn't retry. And a request without a project, a name, a usable phone
  // number and email, the city and a California ZIP is turned away (the form
  // checks all of them before it sends).
  if (lt_check) {
    return NextResponse.json({ success: true, ref: null });
  }
  if (!service) {
    return NextResponse.json({ error: "Please pick a project type" }, { status: 400 });
  }
  if (!name || String(phone ?? "").replace(/\D/g, "").length < 10 || !EMAIL_PATTERN.test(mail)) {
    return NextResponse.json({ error: "Name, phone and email are required" }, { status: 400 });
  }
  if (!city || !ZIP_PATTERN.test(zip) || !isCaliforniaZip(zip)) {
    return NextResponse.json({ error: "The city and a California ZIP code are required" }, { status: 400 });
  }

  const address = addressLine({ street, suite, city, zip });
  const lead = { name, phone, mail, smsConsentAt, bestTime, service, address, street, suite, city, zip };
  const ref = (contactId = null, noteId = null) =>
    createLeadRef({ contactId, noteId, name, phone, mail, smsConsentAt, bestTime, service, address });

  if (!DELIVER) {
    console.log(`Project request, first part (not sent: DELIVER is off):\n${buildLeadText(lead)}`);
    return NextResponse.json({ success: true, ref: ref() });
  }

  // GoHighLevel first: the contact, the note with these three steps, the
  // tags. Email is the fallback when it isn't set up or fails, and goes out
  // as well when the note didn't make it in, so a lead is never dropped.
  if (isGhlConfigured()) {
    try {
      const { contactId, noteId, incomplete } = await saveLead(lead);
      if (incomplete && emailConfigured()) {
        await leadEmail(lead).catch((err) => console.error("Backup email failed:", err));
      }
      return NextResponse.json({ success: true, ref: ref(contactId, noteId) });
    } catch (err) {
      console.error("GoHighLevel delivery failed:", err);
    }
  }

  try {
    await leadEmail(lead);
    return NextResponse.json({ success: true, ref: ref() });
  } catch (err) {
    console.error("Email error:", err);
    return NextResponse.json({ error: "Failed to send" }, { status: 500 });
  }
}
