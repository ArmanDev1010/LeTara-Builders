// The quote form's answers that aren't typed (components/Quote/EstimateForm
// and ScopeStep), as Andranik set them out on 12-01: the contact step's
// "Best time to reach you", and the questions of the last step, Scope. The
// API routes accept only these questions and options, by the same lists, so
// nothing else lands in the lead's note, and they use the time windows to
// place the callback reminder on his calendar (lib/ghl.js). No icons here:
// the server reads this file too.

// The contact step's optional "Best time to reach you" (his wording), each a
// window in Los Angeles time (`from` to `to`, hours on a 24-hour clock).
// "Anytime" (or no answer) means any time the calendar is open.
export const BEST_TIMES = [
  { value: "Morning (9 a.m.–noon Pacific)", from: 9, to: 12 },
  { value: "Afternoon (noon–5 p.m. Pacific)", from: 12, to: 17 },
  { value: "Evening (5–8 p.m. Pacific)", from: 17, to: 20 },
  { value: "Anytime during business hours", from: null, to: null },
];
export const BEST_TIME_HELP = "We'll call during your preferred window when possible.";
export const findBestTime = (value) => BEST_TIMES.find((time) => time.value === value) ?? null;

// The scope's short description of the project: required, a sentence at least.
export const DESCRIPTION = { min: 10, max: 3000 };

// Each question is `one` answer or `many`; `required` ones must be answered
// before the form sends. `note` names it in the lead's note.
const PLANS = {
  id: "plans",
  note: "Plans",
  label: "Where do your plans stand?",
  one: ["I need design help", "I have sketches", "I have architectural drawings", "I have approved plans"],
  required: true,
};

const START = {
  id: "start",
  note: "Target start",
  label: "When would you like to start construction?",
  one: ["As soon as possible", "Within 3 months", "In 3–6 months", "In 6–12 months", "Still exploring"],
  required: true,
};

// commercial projects only (his request): how the space will be used and
// when the business hopes to open
const SPACE_USE = {
  id: "use",
  note: "Space will be used as",
  label: "How will the space be used?",
  one: ["Restaurant or café", "Retail store", "Office", "Medical or wellness", "Salon or studio", "Other"],
  required: true,
};

const OPENING = {
  id: "opening",
  note: "Hoping to open",
  label: "When do you hope to open?",
  one: ["Within 3 months", "In 3–6 months", "In 6–12 months", "In over a year", "Not set yet"],
  required: true,
};

// What the visitor has in mind, not prices of LeTara's: optional.
const budget = (...ranges) => ({ id: "budget", note: "Budget", label: "Budget in mind?", one: [...ranges, "Not sure yet"] });

// by the project picked in the first step (data/estimate.js' titles)
const BUDGETS = {
  "New Construction": budget("Under $500k", "$500k–$1M", "$1M–$2M", "Over $2M"),
  "Home Addition": budget("Under $100k", "$100k–$200k", "$200k–$400k", "Over $400k"),
  ADU: budget("Under $150k", "$150k–$250k", "$250k–$400k", "Over $400k"),
  "Home Remodel": budget("Under $50k", "$50k–$100k", "$100k–$250k", "Over $250k"),
  "Outdoor Living": budget("Under $25k", "$25k–$50k", "$50k–$100k", "Over $100k"),
  Commercial: budget("Under $100k", "$100k–$250k", "$250k–$500k", "Over $500k"),
};
const ANY_BUDGET = budget("Under $50k", "$50k–$150k", "$150k–$400k", "Over $400k");

export const scopeQuestions = (project) => [
  PLANS,
  START,
  ...(project === "Commercial" ? [SPACE_USE, OPENING] : []),
  BUDGETS[project] ?? ANY_BUDGET,
];

// What the visitor can attach (photos of the property, plans, a sketch):
// photos are made smaller in the browser before they're sent (lib/shrinkImage),
// PDFs go as they are. Each file is sent on its own, under the host's 4.5 MB
// limit for a request.
export const ATTACH = {
  max: 8,
  maxBytes: 4 * 1024 * 1024,
  accept: "image/jpeg,image/png,image/heic,image/heif,image/webp,application/pdf",
};

// Only the questions and options this project has, as { [id]: answer(s) }
// (anything else is dropped). `answers` is { [id]: "option" | ["option", …] }.
function picked(project, answers = {}) {
  return scopeQuestions(project).map((q) => {
    const options = q.one ?? q.many;
    const given = [].concat(answers?.[q.id] ?? []).filter((a) => options.includes(a));
    return { q, picks: q.one ? given.slice(0, 1) : options.filter((o) => given.includes(o)) };
  });
}

// The required questions left unanswered (their ids).
export const missingAnswers = (project, answers) =>
  picked(project, answers)
    .filter(({ q, picks }) => q.required && !picks.length)
    .map(({ q }) => q.id);

// The answers as "Plans: I have sketches" lines, each under its `note` name.
export const answerLines = (project, answers) =>
  picked(project, answers)
    .filter(({ picks }) => picks.length)
    .map(({ q, picks }) => `${q.note}: ${picks.join(", ")}`);
