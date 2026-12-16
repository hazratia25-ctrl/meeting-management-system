"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

type CopyButtonProps = {
  value: string;
  label?: string;
  className?: string;
};

export default function CopyButton({
  value,
  label = "کپی کد اتصال",
  className = "",
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
  }, []);

  async function copyValue() {
    if (!value) return;

    try {
      if (typeof navigator !== "undefined" &&
          window.isSecureContext &&
          navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const textarea = document.createElement("textarea");
        textarea.value = value;
        textarea.setAttribute("readonly", "");
        textarea.setAttribute("dir", "ltr");
        textarea.style.position = "fixed";
        textarea.style.opacity = "0";
        textarea.style.pointerEvents = "none";
        document.body.appendChild(textarea);
        textarea.select();
        textarea.setSelectionRange(0, textarea.value.length);
        const successful = document.execCommand("copy");
        document.body.removeChild(textarea);
        if (!successful) throw new Error("Copy command failed");
      }

      setCopied(true);
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      timeoutRef.current = setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  return (
    <button
      type="button"
      onClick={() => void copyValue()}
      disabled={!value}
      aria-label={label}
      title={label}
      className={`inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors duration-200 hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none ${className}`}
      dir="rtl"
    >
      <span className="relative inline-flex h-4 w-4 items-center justify-center">
        <Copy
          aria-hidden="true"
          className={`absolute h-4 w-4 transition-all duration-200 motion-reduce:transition-none ${copied ? "scale-75 opacity-0" : "scale-100 opacity-100"}`}
        />
        <Check
          aria-hidden="true"
          className={`absolute h-4 w-4 text-primary transition-all duration-200 motion-reduce:transition-none ${copied ? "scale-100 opacity-100" : "scale-75 opacity-0"}`}
        />
      </span>
      <span className="sr-only" aria-live="polite">
        {copied ? "کپی شد" : ""}
      </span>
    </button>
  );
}
