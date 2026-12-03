"use client";

import { useEffect, useRef, useState } from "react";
import { TbCheck, TbChevronDown } from "react-icons/tb";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-third";

// One question as a dropdown (11-17: the user found rows of chips
// disorganized), in the project request's dark dress: a box like the text
// fields, with the answer so far, that opens its options over what's below.
// One answer closes it as it's picked (picking it again clears it); several
// (`many`) are ticked and it stays open. A click elsewhere or Escape closes
// it (that Escape doesn't close the dialog), and opening another closes this
// one. `optional` marks it so beside the label; `error` shows under it.
export default function Dropdown({ id, label, options, value, onChange, many = false, optional = false, placeholder, error, help }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const picked = [].concat(value ?? []).filter(Boolean);

  useEffect(() => {
    if (!open) return;
    const outside = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape, true);
    };
  }, [open]);

  const toggle = (option) => {
    if (!many) {
      onChange(picked[0] === option ? undefined : option);
      setOpen(false);
      return;
    }
    onChange(picked.includes(option) ? picked.filter((o) => o !== option) : [...picked, option]);
  };

  return (
    <div ref={rootRef} className="relative min-w-0" data-field={id}>
      <p id={`${id}-label`} className="flex items-baseline justify-between gap-2 pointer-events-none">
        <span className="font-script text-[12px] uppercase tracking-[0.12em] text-white/55">{label}</span>
        {optional && <span className="shrink-0 text-[11.5px] text-white/30">optional</span>}
      </p>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-controls={`${id}-options`}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-describedby={error ? `${id}-error` : help ? `${id}-help` : undefined}
        className={`scroll-mb-40 mt-1.5 w-full h-12 flex items-center justify-between gap-3 px-4 border-b bg-white/[0.04] text-left cursor-pointer transition-colors duration-200 ${focusRing} ${
          error ? "border-red-400" : open ? "border-third" : picked.length ? "border-third/60" : "border-white/20 hover:border-white/45"
        }`}
      >
        <span id={`${id}-value`} className={`truncate text-[16px] ${picked.length ? "text-neutral-50" : "text-white/35"}`}>
          {picked.length ? picked.join(", ") : (placeholder ?? (many ? "Pick any" : "Choose one"))}
        </span>
        <TbChevronDown aria-hidden="true" className={`shrink-0 text-[18px] text-third transition-transform duration-200 ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div
          id={`${id}-options`}
          role="group"
          aria-labelledby={`${id}-label`}
          className="absolute z-30 inset-x-0 top-full mt-1 py-1 border border-white/15 bg-[#171513] shadow-[0_20px_40px_-12px_rgba(0,0,0,0.95)]"
        >
          {options.map((option) => {
            const on = picked.includes(option);
            return (
              <button
                key={option}
                type="button"
                onClick={() => toggle(option)}
                aria-pressed={on}
                className={`w-full flex items-center gap-3 px-4 py-2.5 text-left text-[15px] cursor-pointer transition-colors duration-150 ${focusRing} ${
                  on ? "text-third" : "text-white/85 hover:bg-white/[0.06]"
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`grid place-items-center w-4 h-4 shrink-0 border ${many ? "" : "rounded-full"} ${on ? "border-third bg-third text-neutral-950" : "border-white/30"}`}
                >
                  {on && <TbCheck className="text-[11px]" />}
                </span>
                {option}
              </button>
            );
          })}
        </div>
      )}
      {help && !error && (
        <span id={`${id}-help`} className="block mt-1.5 text-[12.5px] leading-snug text-white/45 pointer-events-none">
          {help}
        </span>
      )}
      {error && (
        <span id={`${id}-error`} className="block mt-1 text-xs text-red-400">
          {error}
        </span>
      )}
    </div>
  );
}
