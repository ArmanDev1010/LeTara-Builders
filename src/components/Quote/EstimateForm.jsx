"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { TbArrowLeft, TbArrowRight, TbCheck, TbPhone } from "react-icons/tb";

import Dropdown from "@/components/Quote/Dropdown";
import ScopeStep from "@/components/Quote/ScopeStep";
import ArrowButton from "@/components/UI/ArrowButton";
import { FormLegalNote, SmsConsent } from "@/components/UI/FormConsent";
import { useModal } from "@/context/ModalContext";
import { useContactForm } from "@/hooks/useContactForm";
import { EMAIL_PATTERN, ZIP_PATTERN, isCaliforniaZip } from "@/lib/fields";
import { PHONE_PATTERN, formatPhoneInput } from "@/lib/phone";
import { BUSINESS, phoneDisplay, phoneHref } from "@/data/business";
import { ESTIMATE_STEPS, projectForPath } from "@/data/estimate";
import { BEST_TIMES, BEST_TIME_HELP } from "@/data/projectDetails";

const EASE = [0.22, 1, 0.36, 1];

// Long enough to see the pick land before the next question slides in.
const ADVANCE_DELAY = 260;

// On the page, how far below the window's top the form is scrolled back to:
// clear of the floating navbar (as the sections' scroll-mt-24).
const PAGE_NAV_CLEAR = 96;

// The last step, Scope: shown once the first three are saved, and from then
// on the earlier steps can't be changed.
const SCOPE = ESTIMATE_STEPS.findIndex((s) => s.id === "scope");

// Each field step's fields, checked before moving on from it.
const STEP_FIELDS = { location: ["street", "suite", "city", "zip"], contact: ["name", "phone", "mail"] };

const slide = {
  enter: (direction) => ({ opacity: 0, x: direction * 28 }),
  center: { opacity: 1, x: 0 },
  exit: (direction) => ({ opacity: 0, x: direction * -28 }),
};

// The nearest ancestor that scrolls on its own (the dialog's body), or null
// when the window scrolls.
function scrollParent(node) {
  for (let el = node?.parentElement; el && el !== document.body; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    if ((overflowY === "auto" || overflowY === "scroll") && el.scrollHeight > el.clientHeight) return el;
  }
  return null;
}

// The nearest ancestor that can scroll, whether or not it has anything to
// scroll yet (the dialog's body), or null when the window scrolls.
function scrollBox(node) {
  for (let el = node?.parentElement; el && el !== document.body; el = el.parentElement) {
    const { overflowY } = getComputedStyle(el);
    if (overflowY === "auto" || overflowY === "scroll") return el;
  }
  return null;
}

// A phone's keyboard is up: the screen that shows is well short of the page's.
const keyboardUp = (vv) => vv.height < window.innerHeight - 120;
// Room left over the keyboard for the floating ˄ ˅ ✓ bar iOS 26 puts there
// (over the page, not part of the keyboard: it covered a field, 11-17).
const KEYBOARD_BAR = 64;

// Brings a field to the middle of what shows of the form: inside its scroll
// box (the dialog's body; on the page, the screen under the navbar), above
// the held button, and above a phone's keyboard and its bar.
// `onlyIfHidden` leaves it where it is if it's already in that room.
// 11-17: the user sent with the email empty on an iPhone and couldn't tell
// what was missing: the plain focus scrolled it only just into view, under
// the held button, and then the keyboard covered it.
function revealField(field, { onlyIfHidden = false } = {}) {
  const box = scrollBox(field);
  const frame = box
    ? box.getBoundingClientRect()
    : { top: document.querySelector("nav")?.getBoundingClientRect().bottom ?? 0, bottom: window.innerHeight };
  const held = field.form?.querySelector("[data-held]");
  let top = frame.top;
  let bottom = frame.bottom - (held ? held.offsetHeight : 0);
  const vv = window.visualViewport;
  if (vv && keyboardUp(vv)) {
    top = Math.max(top, vv.offsetTop);
    bottom = Math.min(bottom, vv.offsetTop + vv.height - KEYBOARD_BAR);
  }
  top += 8;
  bottom -= 8;
  const rect = (field.closest("label") ?? field).getBoundingClientRect();
  if (onlyIfHidden && rect.top >= top && rect.bottom <= bottom) return;
  const shift = (rect.top + rect.bottom) / 2 - (top + bottom) / 2;
  if (box) box.scrollTop += shift;
  else window.scrollBy(0, shift);
}

// 16px at least, on every text field: an iPhone zooms the page in on a field
// smaller than that as it's tapped, and stays zoomed when the keyboard
// closes (the user caught it: the page stuck zoomed in, swipes moving the
// page behind the dialog). Kept clear of the held button when the keyboard
// moves between them (scroll-mb).
const inputClasses =
  "scroll-mb-40 w-full h-12 bg-white/[0.04] border-b px-4 text-[16px] text-neutral-50 outline-none placeholder:text-white/30 transition-colors duration-200";
const borderFor = (error) => (error ? "border-red-400" : "border-white/20 focus:border-third");

function OptionCard({ option, selected, onSelect }) {
  const Icon = option.icon;
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={selected}
      className={`relative w-full flex items-center gap-4 border px-4 py-4 short:py-2.5 550:px-5 text-left transition-colors duration-200 cursor-pointer ${
        selected ? "border-third bg-third/[0.08]" : "border-white/12 bg-white/[0.02] hover:border-white/35"
      }`}
    >
      <span
        className={`grid place-items-center w-11 h-11 short:w-9 short:h-9 shrink-0 border text-[22px] short:text-[19px] transition-colors duration-200 ${
          selected ? "border-third/50 text-third" : "border-white/15 text-white/70"
        }`}
      >
        <Icon />
      </span>
      <span className="min-w-0 pr-5">
        <span className="block text-[15px] font-semibold leading-snug">{option.title}</span>
        <span className="block mt-0.5 text-[13px] leading-snug text-white/50">{option.hint}</span>
      </span>
      {selected && (
        <span className="absolute top-2.5 right-2.5 grid place-items-center w-5 h-5 bg-third text-neutral-950 text-[13px]">
          <TbCheck />
        </span>
      )}
    </button>
  );
}

// The <label> wraps its input, which ties the two together for screen
// readers without an id (the form could be on a page and in the dialog at
// once, and generated ids don't stay stable between server and client).
// `optional` says so beside the label.
function Field({ label, error, optional = false, className = "", children }) {
  return (
    <label className={`block min-w-0 ${className}`}>
      <span className="flex items-baseline justify-between gap-2">
        <span className="font-script text-[12px] uppercase tracking-[0.12em] text-white/55">{label}</span>
        {optional && <span className="shrink-0 text-[11.5px] text-white/30">optional</span>}
      </span>
      {children}
      {error && <span className="block mt-1 text-xs text-red-400">{error.message}</span>}
    </label>
  );
}

// A step of fields with a Continue button: Enter in any field continues too,
// and `onContinue` checks the fields before moving on. `submit` names the
// button instead, `busy` disables it while it sends, and `after` goes
// under it. `sticky` holds the button (and `after`) at the foot of the
// dialog, or of the screen on the page, while the fields scroll, so it's
// always in sight (11-17, the user asked).
function StepForm({ onContinue, submit = "Continue", busy = false, after, sticky = false, children }) {
  const button = (
    <ArrowButton type="submit" disabled={busy} className={`${sticky ? "" : "mt-6"} max-550:w-full`}>
      {submit}
    </ArrowButton>
  );
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        onContinue(event);
      }}
      noValidate
    >
      {children}
      {sticky ? (
        <div data-held className="sticky bottom-0 z-10 mt-6 pt-4 pb-1 short:mt-4 short:pt-3 short:pb-0 bg-[#0d0c0b] shadow-[0_-18px_18px_-6px_#0d0c0b]">
          {button}
          {after}
        </div>
      ) : (
        <>
          {button}
          {after}
        </>
      )}
    </form>
  );
}

// Where the project is (Andranik, 12-01): the city and a California ZIP
// required, the street address and suite optional. The state is California.
// One row of four where there's room; else street and suite, then city and
// ZIP; on a phone one under another. The names and autocomplete tokens let
// browsers fill it in.
function LocationStep({ form, onContinue }) {
  const {
    register,
    formState: { errors },
  } = form;
  return (
    <StepForm onContinue={onContinue}>
      <div className="grid grid-cols-1 @min-[520px]:grid-cols-[minmax(0,1fr)_10rem] @min-[760px]:grid-cols-[minmax(0,2fr)_10rem_minmax(0,1.3fr)_8.5rem] gap-x-4 gap-y-5">
        <Field label="Street address" optional error={errors.street}>
          <input
            {...register("street")}
            type="text"
            autoComplete="address-line1"
            placeholder="House number and street"
            className={`mt-1.5 ${inputClasses} ${borderFor(errors.street)}`}
          />
        </Field>
        <Field label="Suite" optional error={errors.suite}>
          <input
            {...register("suite")}
            type="text"
            autoComplete="address-line2"
            placeholder="Suite or unit"
            className={`mt-1.5 ${inputClasses} ${borderFor(errors.suite)}`}
          />
        </Field>
        <Field label="City" error={errors.city}>
          <input
            {...register("city", { required: "The city is required.", validate: (city) => city.trim() !== "" || "The city is required." })}
            type="text"
            autoComplete="address-level2"
            placeholder="City"
            className={`mt-1.5 ${inputClasses} ${borderFor(errors.city)}`}
          />
        </Field>
        <Field label="ZIP code" error={errors.zip}>
          <input
            {...register("zip", {
              required: "The ZIP code is required.",
              pattern: { value: ZIP_PATTERN, message: "Please enter a 5-digit ZIP code." },
              validate: (zip) => isCaliforniaZip(zip) || "Please enter a California ZIP code.",
            })}
            type="text"
            inputMode="numeric"
            autoComplete="postal-code"
            maxLength={10}
            placeholder="ZIP"
            className={`mt-1.5 ${inputClasses} ${borderFor(errors.zip)}`}
          />
        </Field>
      </div>
    </StepForm>
  );
}

// Full name, phone and email, all required; under the phone, the optional
// "Best time to reach you" (Andranik, 12-01), and the optional text opt-in in
// a box of its own. On a phone one under another; where there's room, the
// name and email across the top, the phone and the best time under them, the
// opt-in across the foot. Its Continue saves the first three steps as a lead
// before the scope (his spec). The phone shapes itself into (747) 777-7777 as
// it's typed (lib/phone, as on HB Links). `lt_check` is a field people never
// see or reach: only a bot fills it in, and the API route quietly drops
// those requests (there's no CAPTCHA).
function ContactStep({ form, bestTime, onBestTime }) {
  const {
    register,
    handleFormSubmit,
    isSubmitting,
    formState: { errors },
  } = form;
  const phoneField = register("phone", {
    required: "Your phone number is required.",
    pattern: { value: PHONE_PATTERN, message: "Please enter a 10-digit phone number." },
  });
  return (
    <StepForm
      onContinue={handleFormSubmit}
      submit={isSubmitting ? "Saving…" : "Continue"}
      busy={isSubmitting}
      after={<FormLegalNote dark className="mt-3 short:mt-2" />}
      sticky
    >
      <div className="grid grid-cols-1 @min-[520px]:grid-cols-2 gap-x-4 gap-y-5 short:gap-y-3">
        <Field label="Full name" error={errors.name}>
          <input
            {...register("name", { required: "Your name is required.", validate: (name) => name.trim() !== "" || "Your name is required." })}
            type="text"
            autoComplete="name"
            placeholder="Your full name"
            className={`mt-1.5 ${inputClasses} ${borderFor(errors.name)}`}
          />
        </Field>
        <Field label="Phone" error={errors.phone} className="@min-[520px]:row-start-2 @min-[520px]:col-start-1">
          <input
            {...phoneField}
            onChange={(event) => {
              formatPhoneInput(event.target);
              return phoneField.onChange(event);
            }}
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            placeholder="(818) 555-0123"
            className={`mt-1.5 ${inputClasses} ${borderFor(errors.phone)}`}
          />
        </Field>
        <div className="@min-[520px]:row-start-2 @min-[520px]:col-start-2">
          <Dropdown
            id="best-time"
            label="Best time to reach you"
            options={BEST_TIMES.map((time) => time.value)}
            value={bestTime}
            onChange={(value) => onBestTime(value ?? "")}
            optional
            placeholder="No preference"
            help={BEST_TIME_HELP}
          />
        </div>
        <Field label="Email" error={errors.mail} className="@min-[520px]:row-start-1 @min-[520px]:col-start-2">
          <input
            {...register("mail", {
              required: "Your email is required.",
              pattern: { value: EMAIL_PATTERN, message: "Please enter a valid email address." },
            })}
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@example.com"
            className={`mt-1.5 ${inputClasses} ${borderFor(errors.mail)}`}
          />
        </Field>
        <SmsConsent register={register} dark className="@min-[520px]:col-span-2" />
      </div>
      <div aria-hidden="true" className="sr-only">
        <input type="text" tabIndex={-1} autoComplete="off" {...register("lt_check")} />
      </div>
    </StepForm>
  );
}

// The progress, as Andranik asked (12-01), the same on every screen: the four
// steps in a row, "Project Type → Location → Contact → Scope", in the
// typewriter face. The step being answered is gold and underlined, the ones
// done are white (with a check where there's room), the rest pale. A step
// already reached goes back to it, until the first three are saved. It lays
// itself out by the form's own width (@container), not the screen's: the
// form is also in the homepage's narrower contact column.
function StepProgress({ step, reached, locked, onJump }) {
  return (
    <div className="@container mt-4 short:mt-3">
      <ol
        aria-label="Progress"
        className="flex flex-wrap items-center gap-x-1 @min-[340px]:gap-x-1.5 @min-[440px]:gap-x-2.5 gap-y-1 font-script uppercase text-[10.5px] tracking-[0.02em] @min-[340px]:tracking-[0.04em] @min-[440px]:text-[12px] @min-[440px]:tracking-[0.12em]"
      >
        {ESTIMATE_STEPS.map((s, i) => {
          const current = i === step;
          const done = i < reached && !current;
          const open = i <= reached && !current && i >= locked;
          return (
            <Fragment key={s.id}>
              {i > 0 && (
                <li aria-hidden="true" className="text-white/25 pointer-events-none">
                  →
                </li>
              )}
              <li>
                <button
                  type="button"
                  onClick={() => onJump(i)}
                  disabled={!open}
                  aria-current={current ? "step" : undefined}
                  className={`relative flex items-center gap-1 py-1 whitespace-nowrap transition-colors duration-200 disabled:cursor-default enabled:cursor-pointer ${
                    current ? "text-third font-bold" : done ? "text-white/80 enabled:hover:text-third" : "text-white/30"
                  }`}
                >
                  {done && <TbCheck aria-hidden="true" className="@max-[440px]:hidden shrink-0 text-third text-[13px]" />}
                  {s.label}
                  {done && <span className="sr-only"> (done)</span>}
                  {current && <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-[2px] bg-third" />}
                </button>
              </li>
            </Fragment>
          );
        })}
      </ol>
    </div>
  );
}

// Along the foot of the dialog: the number, for anyone who'd rather talk,
// and the license (on a phone, just the number, on one line).
function TalkStrip() {
  const phone = phoneHref();
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 550:px-8 1080:px-10 py-4 short:py-3 border-t border-white/10 bg-white/[0.03]">
      {phone && (
        <p className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13.5px] text-white/50 pointer-events-none">
          Rather talk it through?
          <a
            href={phone}
            className="pointer-events-auto inline-flex items-center gap-1.5 text-[15px] font-semibold text-neutral-50 hover:text-third transition-colors duration-200"
          >
            <TbPhone aria-hidden="true" className="text-third" /> {phoneDisplay()}
          </a>
        </p>
      )}
      <p className="max-550:hidden font-script text-[11px] uppercase tracking-[0.14em] text-white/35 pointer-events-none">
        Licensed &amp; insured{BUSINESS.license ? ` · CSLB #${BUSINESS.license}` : ""}
      </p>
    </div>
  );
}

// The project request, as Andranik set it out (12-01), in four steps:
// Project Type (one pick, which moves straight on; on a service page that
// service is picked already and can be changed), Location, Contact (whose
// Continue saves those three steps as a lead in GoHighLevel, so it's there
// even if the visitor stops), then Scope (Quote/ScopeStep), whose "Send
// Project Details" completes the lead and opens the thank-you. No calendar:
// the visitor gives a best time to reach them, and the call is set on
// Andranik's side. Steps and options live in data/estimate.js and
// data/projectDetails.js. The dialog and the pages' contact sections both
// use it; a section sets `talk={false}`, its phone number already being
// beside it.
export default function EstimateForm({ talk = true }) {
  const { openThanks } = useModal();
  const pathname = usePathname();
  const preselected = projectForPath(pathname);
  const [step, setStep] = useState(0);
  const [reached, setReached] = useState(0); // the furthest step reached
  const [direction, setDirection] = useState(1);
  const [project, setProject] = useState(preselected);
  const [bestTime, setBestTime] = useState("");
  const [sent, setSent] = useState(null); // the API's reply once the first three steps are in: { ref }
  const cardRef = useRef(null);
  const advanceTimer = useRef(null);
  const hasMoved = useRef(false);

  const current = ESTIMATE_STEPS[step];
  // on a service page, a line saying its service is picked already (on a
  // phone the Continue link is below the options, out of sight)
  const lede =
    current.id === "project" && preselected && project === preselected
      ? `We've picked ${preselected} for you. Tap it to continue, or choose another.`
      : current.lede;

  // a new service page, before anything's been answered: its service picked
  useEffect(() => {
    if (!hasMoved.current) setProject(preselected);
  }, [preselected]);

  const goTo = (index) => {
    clearTimeout(advanceTimer.current);
    hasMoved.current = true;
    setDirection(index > step ? 1 : -1);
    setStep(index);
    setReached((r) => Math.max(r, index));
  };

  const form = useContactForm({
    extraData: { service: project, bestTime },
    onSent: (result) => {
      setSent({ ref: result?.ref ?? null });
      goTo(SCOPE);
    },
    // the first field it was turned away for, in view and focused
    onInvalid: (errors, event) => {
      const name = Object.keys(errors)[0];
      const field = name && event?.target?.querySelector?.(`[name="${name}"]`);
      if (!field) return;
      revealField(field);
      field.focus({ preventScroll: true });
    },
  });
  // the scope sent: the thank-you, and the form starts over
  const finish = () => {
    openThanks({ name: form.getValues("name") ?? "", bestTime });
    form.reset();
    setProject(preselected);
    setBestTime("");
    setSent(null);
    setReached(0);
    goTo(0);
  };

  // a project picked shows, then moves on
  const choose = (title) => {
    setProject(title);
    clearTimeout(advanceTimer.current);
    advanceTimer.current = setTimeout(() => goTo(step + 1), ADVANCE_DELAY);
  };
  // Moving forward (Continue, or a later step in the progress) checks the
  // fields of the step being left, so a field emptied on coming back can't be
  // skipped past; the project must be picked first.
  const goForward = async (index) => {
    if (current.id === "project" && !project) return;
    const fields = STEP_FIELDS[current.id];
    if (!fields || (await form.trigger(fields))) goTo(index);
  };
  // once the first three steps are saved, they stay as they were
  const jump = (index) => (sent ? undefined : index < step ? goTo(index) : goForward(index));

  useEffect(() => () => clearTimeout(advanceTimer.current), []);

  // In the dialog, with a phone's keyboard up, the field being typed in stays
  // in what shows: the form gets room at its foot as tall as the keyboard
  // (a field near its end couldn't otherwise be scrolled above it), and a
  // field the keyboard or its bar covers moves to the middle of what's left
  // (revealField). On the page the browser brings fields above the keyboard
  // itself. 11-17: on the user's iPhone a field sent empty was focused under
  // the keyboard's bar.
  useEffect(() => {
    const vv = window.visualViewport;
    const card = cardRef.current;
    if (!vv || !card?.closest('[role="dialog"]')) return;
    let frame = 0;
    const fit = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const field = document.activeElement;
        const typing = card.contains(field) && field.matches("input:not([type=checkbox]):not([type=radio]), textarea");
        const up = typing && keyboardUp(vv);
        card.style.paddingBottom = up ? `${Math.round(window.innerHeight - vv.height)}px` : "";
        if (up) revealField(field, { onlyIfHidden: true });
      });
    };
    vv.addEventListener("resize", fit);
    card.addEventListener("focusin", fit);
    return () => {
      cancelAnimationFrame(frame);
      vv.removeEventListener("resize", fit);
      card.removeEventListener("focusin", fit);
      card.style.paddingBottom = "";
    };
  }, []);

  // Once the next question has settled, bring the form's top back into view
  // if it scrolled away: in the dialog on a phone, where the options sit below
  // the fold, and on the page, where one step is taller than the next. On the
  // page it stops below the floating navbar.
  useEffect(() => {
    if (!hasMoved.current) return;
    const id = setTimeout(() => {
      const card = cardRef.current;
      if (!card) return;
      const scroller = scrollParent(card);
      if (scroller) {
        const top = card.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
        if (top < 0) scroller.scrollTo({ top: scroller.scrollTop + top - 12, behavior: "smooth" });
      } else if (!card.closest('[role="dialog"]')) {
        const top = card.getBoundingClientRect().top - PAGE_NAV_CLEAR;
        if (top < 0) window.scrollTo({ top: window.scrollY + top, behavior: "smooth" });
      }
    }, 420);
    return () => clearTimeout(id);
  }, [step]);

  let body;
  if (current.id === "project") {
    // two columns when there's room; an odd last option ("Not Sure Yet") spans both
    body = (
      <div className="grid gap-2.5 grid-cols-1 @min-[540px]:grid-cols-2 @min-[540px]:[&>*:last-child:nth-child(odd)]:col-span-2">
        {current.options.map((option) => (
          <OptionCard key={option.title} option={option} selected={project === option.title} onSelect={() => choose(option.title)} />
        ))}
      </div>
    );
  } else if (current.id === "location") {
    body = <LocationStep form={form} onContinue={() => goForward(step + 1)} />;
  } else if (current.id === "contact") {
    body = <ContactStep form={form} bestTime={bestTime} onBestTime={setBestTime} />;
  } else {
    body = sent && <ScopeStep project={project} sent={sent} onDone={finish} />;
  }

  // From 550px a steady height, so the dialog doesn't jump about as the steps
  // change; on a phone only as tall as the step, as HB Links' is.
  return (
    <div ref={cardRef} className="flex flex-col 550:min-h-[min(560px,82dvh)]">
      <div className="flex-1 flex flex-col">
        <div className="flex-1 min-w-0 px-5 550:px-8 1080:px-10 pt-5 550:pt-7 short:pt-4 pb-5 550:pb-6 short:pb-4 flex flex-col">
          <StepProgress step={step} reached={reached} locked={sent ? SCOPE : 0} onJump={jump} />
          <div className="pointer-events-none">
            <AnimatePresence mode="wait" initial={false}>
              <motion.h2
                key={current.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2 }}
                className="mt-4 short:mt-3 font-display uppercase text-[28px] 550:text-[36px] 700:text-[40px] short:700:text-[36px] leading-none tracking-[0.01em]"
              >
                {current.question}
              </motion.h2>
            </AnimatePresence>
            {/* a line under the question; on a short window it gives its room to the step */}
            {lede && <p className="short:hidden mt-2 text-[14px] 550:text-[15px] leading-snug text-white/55">{lede}</p>}
          </div>

          {/* @container: the steps lay themselves out by this column's width.
              Clipped sideways for the slide (clip, not hidden, so the held
              buttons can stick to the dialog's foot) */}
          <div className="@container pt-6 pb-6 short:pt-4 short:pb-4 overflow-x-clip">
            <AnimatePresence mode="wait" initial={false} custom={direction}>
              <motion.div
                key={current.id}
                custom={direction}
                variants={slide}
                initial="enter"
                animate="center"
                exit="exit"
                transition={{ duration: 0.28, ease: EASE }}
              >
                {body}
              </motion.div>
            </AnimatePresence>
          </div>

          <div className="mt-auto flex items-center justify-between gap-4 font-script text-[12px] uppercase tracking-[0.12em]">
            {step > 0 && !sent ? (
              <button
                type="button"
                onClick={() => goTo(step - 1)}
                className="flex items-center gap-1.5 text-white/50 hover:text-white transition-colors duration-200 cursor-pointer"
              >
                <TbArrowLeft /> Back
              </button>
            ) : (
              <span />
            )}
            {current.id === "project" &&
              (project ? (
                <button
                  type="button"
                  onClick={() => goTo(step + 1)}
                  className="flex items-center gap-1.5 text-third hover:text-white transition-colors duration-200 cursor-pointer"
                >
                  Continue <TbArrowRight />
                </button>
              ) : (
                <span className="text-white/40 pointer-events-none">Tap to continue</span>
              ))}
          </div>
        </div>
      </div>
      {talk && <TalkStrip />}
    </div>
  );
}
