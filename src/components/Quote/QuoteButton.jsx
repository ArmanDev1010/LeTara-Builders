"use client";

import { useModal } from "@/context/ModalContext";
import ArrowButton from "@/components/UI/ArrowButton";

// "Start Your Project" (Andranik, 12-01; it read "Get a Free Quote"): opens
// the project request (QuoteModals). `tone="light"` on a white section.
export default function QuoteButton({ tone, className = "" }) {
  const { toggleModal } = useModal();
  return (
    <ArrowButton type="button" onClick={toggleModal} aria-haspopup="dialog" tone={tone} className={className}>
      Start Your Project
    </ArrowButton>
  );
}
