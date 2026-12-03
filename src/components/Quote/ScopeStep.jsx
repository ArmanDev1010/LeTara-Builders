"use client";

import { useEffect, useRef, useState } from "react";
import toast from "react-hot-toast";
import { TbCheck, TbFileTypePdf, TbLoader2, TbPaperclip, TbX } from "react-icons/tb";
import Dropdown from "@/components/Quote/Dropdown";
import ArrowButton from "@/components/UI/ArrowButton";
import { ATTACH, DESCRIPTION, missingAnswers, scopeQuestions } from "@/data/projectDetails";
import { phoneDisplay } from "@/data/business";
import { shrinkImage } from "@/lib/shrinkImage";

const focusRing = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-third";
const label = "font-script text-[12px] uppercase tracking-[0.12em] text-white/55";

const kb = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`);

// A file in the list: its picture (or a PDF mark), name and size, and how
// its upload is going; removable until it's sent.
function FileRow({ item, onRemove, busy }) {
  return (
    <li className="flex items-center gap-3 border border-white/12 bg-white/[0.02] p-2 pr-3">
      <span className="grid place-items-center w-11 h-11 shrink-0 overflow-hidden bg-white/[0.05] text-third pointer-events-none">
        {item.preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.preview} alt="" className="w-full h-full object-cover" />
        ) : (
          <TbFileTypePdf aria-hidden="true" className="text-[22px]" />
        )}
      </span>
      <span className="min-w-0 flex-1 pointer-events-none">
        <span className="block truncate text-[13.5px] text-neutral-50">{item.file.name}</span>
        <span className="block text-[12px] text-white/45">
          {item.status === "failed" ? "Didn't go through" : item.status === "sent" ? "Sent" : kb(item.file.size)}
        </span>
      </span>
      {item.status === "sending" ? (
        <TbLoader2 aria-label="Sending" className="shrink-0 text-[18px] text-third animate-spin" />
      ) : item.status === "sent" ? (
        <TbCheck aria-label="Sent" className="shrink-0 text-[18px] text-third" />
      ) : (
        !busy && (
          <button
            type="button"
            onClick={onRemove}
            aria-label={`Remove ${item.file.name}`}
            className={`grid place-items-center w-8 h-8 shrink-0 text-white/50 hover:text-white cursor-pointer ${focusRing}`}
          >
            <TbX className="text-[16px]" />
          </button>
        )
      )}
    </li>
  );
}

// The project request's last step, Scope (Andranik, 12-01), shown once its
// first three steps are saved (`sent.ref`): a short description of the
// project, where its plans stand and when construction should start (all
// required; "Still exploring" is a timing), for a commercial project also how
// the space will be used and when the business hopes to open (required), then
// a budget and photos or plans (optional). "Send Project Details" sends each
// file on its own (photos made smaller first, lib/shrinkImage), then the
// scope with the files' addresses (app/api/contact/scope), which completes
// the lead; then the thank-you opens (`onDone`). If the scope doesn't go
// through, it stays here to try again (files already sent aren't sent twice).
export default function ScopeStep({ project, sent, onDone }) {
  const questions = scopeQuestions(project);
  const [description, setDescription] = useState("");
  const [answers, setAnswers] = useState({});
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState(null);
  const [tried, setTried] = useState(false); // a send was attempted: show what's missing
  const previews = useRef([]);
  const rootRef = useRef(null);

  // the pictures' object URLs go when the step does
  useEffect(() => () => previews.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const shortDescription = description.trim().length < DESCRIPTION.min;
  const missing = missingAnswers(project, answers);
  const errorFor = (id) => (tried && missing.includes(id) ? "Please choose one." : null);

  const setFile = (id, patch) => setFiles((list) => list.map((f) => (f.id === id ? { ...f, ...patch } : f)));

  const add = async (picked) => {
    const room = ATTACH.max - files.length;
    if (picked.length > room) toast.error(`Up to ${ATTACH.max} files, please.`);
    const added = [];
    for (const original of picked.slice(0, Math.max(0, room))) {
      const pdf = original.type === "application/pdf";
      let file = pdf ? original : await shrinkImage(original);
      // a photo the browser can't open (HEIC outside Safari): as it is, if
      // it's a JPEG or PNG small enough to send
      if (!file && /^image\/(jpeg|png)$/.test(original.type) && original.size <= ATTACH.maxBytes) file = original;
      if (!file) {
        toast.error(`${original.name} couldn't be opened. Please attach it as a JPG or PNG.`);
        continue;
      }
      if (file.size > ATTACH.maxBytes) {
        toast.error(`${original.name} is over 4 MB. Bring it to the call, or email it to us.`);
        continue;
      }
      const preview = pdf ? null : URL.createObjectURL(file);
      if (preview) previews.current.push(preview);
      added.push({ id: `${Date.now()}-${Math.random()}`, file, preview, status: "ready", url: null });
    }
    setFiles((list) => [...list, ...added]);
  };

  // the first thing still to answer, in the middle of what shows, focused
  const showMissing = () => {
    const first = shortDescription ? "description" : `scope-${missing[0]}`;
    const field = rootRef.current?.querySelector(`[data-field="${first}"]`);
    if (!field) return;
    field.scrollIntoView({ block: "center", behavior: "smooth" });
    field.querySelector("textarea, button")?.focus({ preventScroll: true });
  };

  const send = async () => {
    if (shortDescription || missing.length) {
      setTried(true);
      toast.error(shortDescription ? "Please add a sentence or two about the project." : "Please answer the questions marked in red.");
      requestAnimationFrame(showMissing);
      return;
    }
    setBusy(true);
    // each file once: those sent on an earlier try keep their address
    const done = files.filter((f) => f.status === "sent");
    const uploaded = done.map((f) => ({ name: f.file.name, url: f.url })).filter((f) => f.url);
    const failed = [];
    const toSend = files.filter((f) => f.status !== "sent");
    for (const [i, item] of toSend.entries()) {
      setProgress(`Sending file ${i + 1} of ${toSend.length}…`);
      setFile(item.id, { status: "sending" });
      try {
        const body = new FormData();
        body.append("ref", sent.ref);
        body.append("file", item.file, item.file.name);
        const res = await fetch("/api/contact/files", { method: "POST", body });
        if (!res.ok) throw new Error(String(res.status));
        const { url } = await res.json();
        if (url) uploaded.push({ name: item.file.name, url });
        setFile(item.id, { status: "sent", url });
      } catch {
        failed.push(item.file.name);
        setFile(item.id, { status: "failed" });
      }
    }
    setProgress("Sending…");
    try {
      const res = await fetch("/api/contact/scope", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ref: sent.ref, description, answers, files: uploaded, failed }),
      });
      if (!res.ok) {
        const { error } = await res.json().catch(() => ({}));
        throw new Error(error || String(res.status));
      }
    } catch (err) {
      setBusy(false);
      setProgress(null);
      const reason = /^\d+$/.test(err.message) ? "Please try again." : `${err.message}.`;
      toast.error(`Your project details didn't go through. ${reason}`);
      return;
    }
    if (failed.length) {
      toast.error(`${failed.length === 1 ? "A file" : `${failed.length} files`} didn't go through. You can text ${failed.length === 1 ? "it" : "them"} to ${phoneDisplay()}.`, { duration: 8000 });
    }
    setBusy(false);
    setProgress(null);
    onDone();
  };

  const descriptionError = tried && shortDescription;

  return (
    <div ref={rootRef}>
      {/* what they're planning, in their own words, first */}
      <label className="block" data-field="description">
        <span className="block font-script text-[12px] uppercase tracking-[0.12em] text-white/55">About the project</span>
        <textarea
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          rows={3}
          maxLength={DESCRIPTION.max}
          aria-invalid={descriptionError ? true : undefined}
          placeholder="What you'd like to build or change, roughly how big, and anything we should know."
          className={`scroll-mb-40 mt-1.5 w-full bg-white/[0.04] border-b px-4 py-3 text-[16px] leading-relaxed text-neutral-50 outline-none resize-none placeholder:text-white/30 transition-colors duration-200 ${
            descriptionError ? "border-red-400" : "border-white/20 focus:border-third"
          }`}
        />
        {descriptionError && <span className="block mt-1 text-xs text-red-400">Please add a sentence or two about the project.</span>}
      </label>

      <div className="mt-5 grid gap-x-4 gap-y-5 @min-[640px]:grid-cols-2">
        {questions.map((question) => (
          <Dropdown
            key={question.id}
            id={`scope-${question.id}`}
            label={question.label}
            options={question.one ?? question.many}
            many={Boolean(question.many)}
            optional={!question.required}
            value={answers[question.id]}
            onChange={(value) => setAnswers((prev) => ({ ...prev, [question.id]: value }))}
            error={errorFor(question.id)}
          />
        ))}
      </div>

      <div className="mt-6">
        <p className="flex items-baseline justify-between gap-2 pointer-events-none">
          <span className={label}>Photos or plans</span>
          <span className="text-[11.5px] text-white/30">optional</span>
        </p>
        {files.length < ATTACH.max && !busy && (
          <label
            className="mt-1.5 flex items-center gap-3 border border-dashed border-white/25 px-4 py-3.5 cursor-pointer hover:border-third transition-colors duration-200 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-third"
          >
            <TbPaperclip aria-hidden="true" className="shrink-0 text-[20px] text-third" />
            <span className="min-w-0">
              <span className="block text-[14.5px] font-semibold text-neutral-50">Add photos or plans</span>
              <span className="block text-[12.5px] text-white/45">Up to {ATTACH.max} files: photos, or PDFs up to 4 MB</span>
            </span>
            <input
              type="file"
              multiple
              accept={ATTACH.accept}
              className="sr-only"
              onChange={(event) => {
                add([...event.target.files]);
                event.target.value = "";
              }}
            />
          </label>
        )}
        {files.length > 0 && (
          <ul className="mt-2 grid gap-1.5 @min-[640px]:grid-cols-2">
            {files.map((item) => (
              <FileRow key={item.id} item={item} busy={busy} onRemove={() => setFiles((list) => list.filter((f) => f.id !== item.id))} />
            ))}
          </ul>
        )}
      </div>

      {/* held at the dialog's foot while the questions scroll, so it's never
          out of sight */}
      <div className="sticky bottom-0 z-10 mt-6 pt-4 pb-1 bg-[#0d0c0b] shadow-[0_-18px_18px_-6px_#0d0c0b]">
        <ArrowButton type="button" onClick={send} disabled={busy || !sent.ref} className="max-550:w-full">
          {progress ?? "Send Project Details"}
        </ArrowButton>
      </div>
    </div>
  );
}
