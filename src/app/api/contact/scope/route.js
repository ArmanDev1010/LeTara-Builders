import { NextResponse } from "next/server";
import { DESCRIPTION, missingAnswers } from "@/data/projectDetails";
import { completeLead, isGhlConfigured } from "@/lib/ghl";
import { readLeadRef } from "@/lib/leadRef";
import { DELIVER, buildLeadText } from "@/lib/leads";
import { emailConfigured, sendOfficeEmail } from "@/lib/mail";

// The project request's last step, Scope ("Send Project Details"; Andranik,
// 12-01): the description, the answers picked and the files attached
// (already sent, one by one, to ../files, whose replies the form passes back
// here), for the lead the first part saved (a valid `ref`, lib/leadRef). In
// GoHighLevel the lead's note is rewritten with all four steps, and the
// opportunity and a private callback reminder are added (completeLead); by
// email when that isn't set up or fails. Only the questions and options of
// data/projectDetails make it into the note.
export async function POST(req) {
  const body = await req.json().catch(() => ({}));
  const lead = readLeadRef(body.ref);
  if (!lead) return NextResponse.json({ error: "This request has expired. Please send it again" }, { status: 400 });

  const clean = (value, max) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
  const description = String(body.description ?? "").trim().slice(0, DESCRIPTION.max);
  const answers = body.answers && typeof body.answers === "object" ? body.answers : {};
  if (description.length < DESCRIPTION.min) {
    return NextResponse.json({ error: "Please add a sentence or two about the project" }, { status: 400 });
  }
  if (missingAnswers(lead.service, answers).length) {
    return NextResponse.json({ error: "Please answer the questions about your plans and timing" }, { status: 400 });
  }
  const files = (Array.isArray(body.files) ? body.files : [])
    .slice(0, 12)
    .map((f) => ({ name: clean(f?.name, 120), url: clean(f?.url, 600) }))
    .filter((f) => f.name && /^https:\/\/[^\s]+$/.test(f.url));
  const failed = (Array.isArray(body.failed) ? body.failed : []).slice(0, 12).map((name) => clean(name, 120)).filter(Boolean);
  const scope = { description, answers, files, failed };

  if (!DELIVER) {
    console.log(`Project request, complete (not sent: DELIVER is off):\n${buildLeadText(lead, { scope })}`);
    return NextResponse.json({ success: true });
  }

  if (lead.contactId && isGhlConfigured()) {
    try {
      await completeLead(lead, scope);
      return NextResponse.json({ success: true });
    } catch (err) {
      console.error("GoHighLevel scope failed:", err);
    }
  }

  if (!emailConfigured()) return NextResponse.json({ error: "Failed to send" }, { status: 500 });
  try {
    await sendOfficeEmail({
      subject: `Website request — ${lead.name}: the project's scope`,
      heading: `${lead.name}'s request, complete`,
      text: buildLeadText(lead, { scope }),
      replyTo: lead.mail,
    });
    return NextResponse.json({ success: true });
  } catch (err) {
    console.error("Scope email failed:", err);
    return NextResponse.json({ error: "Failed to send" }, { status: 500 });
  }
}
