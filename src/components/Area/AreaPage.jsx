import AreaServices from "@/components/Area/AreaServices";
import HeroCopy from "@/components/Hero/HeroCopy";
import ServiceHero from "@/components/Hero/ServiceHero";
import Contact from "@/components/Home/Contact";
import FAQ from "@/components/Home/FAQ";
import Process from "@/components/Home/Process";
import ServiceAreas from "@/components/Home/ServiceAreas";
import { buildAreaSchema, buildBreadcrumbs } from "@/lib/seo";

// An area page (data/area-pages), served at /design-build-contractor-<slug>,
// built like a service page, in the same order (the user liked how those
// were handled): what LeTara builds there, shown, then how it goes, the
// form, the questions and the map.
//
//   the turntable hero: one Craftsman home with every service on its lot,
//     coming together, the area's name in outline behind it
//     (Hero/ServiceHero, the `property` asset);
//   What we build: a dark card per service, the lead one large, each
//     opening its page (Area/AreaServices: the homepage's bento until 11-16,
//     when the two swapped and the homepage took the drawing of the home);
//   How we work: the homepage's five steps;
//   the quote form (the homepage's);
//   the area's own questions (the homepage's FAQ);
//   Where we build: the map, opening on the Google listing as on every
//     page (11-25, the user; it opened on this area until then), linking
//     to the areas' pages, last (the user tried it before the questions on 11-12 and swapped
//     them back).
//
// Mainly white; the hero, the form and the areas are black. Scene numbers
// run in page order. (11-11, rejected: a film-slate hero, a call sheet of
// facts as the first section, a street of two houses, a modern house with
// its ADU set apart, three notes on the area's history and rules ("a
// history lesson"), and "Project ideas", a tabbed switcher with drawings.
// 11-12: "Where do you want to start?", goals on a honeycomb opening how
// we'd go about each here, one call to action too many; then "Neighborhoods
// we cover", tiles of the area's neighborhoods and its neighbors; then
// "Building in <area>", written local descriptions per service. The user
// scrapped the slot until they decide what goes there.)
export default function AreaPage({ page }) {
  const { name } = page;
  const order = ["services", "process", "quote", "faq", "areas"];
  const number = (id) => String(order.indexOf(id) + 1).padStart(2, "0");
  const schemas = [
    buildAreaSchema(page),
    buildBreadcrumbs([
      { name: "Home", path: "" },
      { name, path: page.href },
    ]),
  ];

  return (
    <main>
      {schemas.map((schema) => (
        <script key={schema["@type"]} type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
      ))}

      <ServiceHero asset="property" word={name} label={`A Craftsman home in ${name} with every kind of project LeTara builds on its lot`}>
        <HeroCopy
          crumbs={[
            { label: "Home", href: "/" },
            { label: "Service Areas", href: "/#service-areas" },
            { label: name },
          ]}
          title={
            <>
              Design-Build Contractor <br /> in <span className="italic whitespace-nowrap">{name}.</span>
            </>
          }
          lede={page.hero}
          place={name}
        />
      </ServiceHero>

      <AreaServices number={number("services")} heading={["What we build", `in ${name}.`]} local={page.local} />
      <Process number={number("process")} intro={`How a project in ${name} goes with us, from the first call to the final walkthrough. We design it with you, or build from plans you already have.`} />
      <Contact
        number={number("quote")}
        heading={["Building in", `${name}?`]}
        intro="Four quick steps, a couple of minutes, and someone from our team calls you for a free phone consultation."
      />
      <FAQ
        number={number("faq")}
        heading={["What homeowners ask", `in ${name}.`]}
        intro="Don't see yours? Ask us directly. There's no such thing as a small question when it's your home."
        faqs={page.faqs}
      />
      <ServiceAreas
        number={number("areas")}
        intro="From the Valley to the hills around it. Pick a city to see it on the map and open its page; if yours isn't here, ask: we may still build there."
      />
    </main>
  );
}
