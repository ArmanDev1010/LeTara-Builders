import { TbBuildingStore, TbCrane, TbHelp, TbHomeEdit, TbHomePlus, TbStairsUp, TbTrees } from "react-icons/tb";
import { servicePageHref } from "@/lib/routes";

// The step-by-step project request (components/Quote/EstimateForm). Each
// project's `title` is also the value sent with the request, so the lead
// reads exactly what the visitor picked. The services of data/services.js,
// in Andranik's order (his yard sign), each with its service page's slug
// (`service`), so the form opened on that page starts with it picked.
export const PROJECT_OPTIONS = [
  { title: "New Construction", hint: "a new home from the ground up, or a rebuild", icon: TbCrane, service: "new-construction" },
  { title: "Home Addition", hint: "more room on one level: a new wing or a bigger room", icon: TbStairsUp, service: "home-additions" },
  { title: "ADU", hint: "a second home on your lot, attached or detached", icon: TbHomePlus, service: "adu-contractor" },
  { title: "Home Remodel", hint: "kitchen, baths or the whole house", icon: TbHomeEdit, service: "home-remodeling" },
  { title: "Outdoor Living", hint: "pergolas, patios and outdoor kitchens", icon: TbTrees, service: "outdoor-living" },
  { title: "Commercial", hint: "a build-out for an office, shop or restaurant", icon: TbBuildingStore, service: "commercial-construction" },
  { title: "Not Sure Yet", hint: "we'll help you work out what fits", icon: TbHelp, service: null },
];

// The four steps, as Andranik set them out (12-01): Project Type → Location
// → Contact → Scope, shown as that progress line on every screen. `label` is
// its name there, `question` the step's heading, `lede` a line under it. The
// contact step's Continue saves the first three steps as a lead in
// GoHighLevel; the scope step's "Send Project Details" completes it (the full
// note, the opportunity and a private callback reminder on his calendar).
// The scope's questions are in data/projectDetails.js.
export const ESTIMATE_STEPS = [
  { id: "project", label: "Project Type", question: "What are you building?", options: PROJECT_OPTIONS },
  { id: "location", label: "Location", question: "Where's the property?" },
  { id: "contact", label: "Contact", question: "How can we reach you?" },
  {
    id: "scope",
    label: "Scope",
    question: "What's the scope?",
    lede: "The last step: a few words about the project, so we're ready when we call.",
  },
];

export const findProject = (title) => PROJECT_OPTIONS.find((option) => option.title === title) ?? null;

// The project a service page is about (its address), or null elsewhere. The
// page's own path counts too (/services/<slug>, what the rewrite serves):
// a service page is built ahead under it, so the server's form must pick
// the same service the browser's does, or the page fails to hydrate.
export const projectForPath = (pathname) =>
  PROJECT_OPTIONS.find(
    (option) => option.service && (servicePageHref(option.service) === pathname || `/services/${option.service}` === pathname)
  )?.title ?? null;
