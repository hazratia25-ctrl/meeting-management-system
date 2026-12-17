"use client";

import * as React from "react";
import { Check } from "lucide-react";
import { cn, fa } from "@/lib/utils";
import {
  formatIranMobile,
  isIranMobile,
  mobileOperator,
  normalizeIranMobile,
} from "@/lib/persian";

export interface PhoneInputProps {
  value?: string;
  /** Receives the 10-digit national number and its validity. */
  onChange?: (digits: string, valid: boolean) => void;
  className?: string;
  id?: string;
  autoFocus?: boolean;
}

/** ورودی شماره موبایل ایران با پیش‌شماره ثابت و تشخیص اپراتور. */
export function PhoneInput({
  value,
  onChange,
  className,
  id,
  autoFocus,
}: PhoneInputProps) {
  const [internal, setInternal] = React.useState("");
  const hintId = React.useId();
  const digits = normalizeIranMobile(value ?? internal);
  const valid = isIranMobile(digits);
  const operator = mobileOperator(digits);
  const invalid = digits.length === 10 && !valid;

  function update(next: string) {
    const normalized = normalizeIranMobile(next);
    if (value === undefined) setInternal(normalized);
    onChange?.(normalized, isIranMobile(normalized));
  }

  return (
    <div dir="rtl" className={cn("w-full space-y-1.5", className)}>
      <div
        dir="ltr"
        className={cn(
          "flex h-11 min-w-0 items-center gap-2 rounded-field border bg-background px-3 shadow-field transition-colors duration-200 motion-reduce:transition-none",
          invalid ? "border-destructive/60" : "border-input",
          "focus-within:ring-2 focus-within:ring-ring/60",
        )}
      >
        <span
          aria-hidden="true"
          className="shrink-0 select-none text-sm font-medium text-muted-foreground"
        >
          +۹۸
        </span>
        <input
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          autoFocus={autoFocus}
          value={fa(formatIranMobile(digits))}
          onChange={(event) => update(event.target.value)}
          placeholder="۹۱۲ ۳۴۵ ۶۷۸۹"
          aria-describedby={hintId}
          aria-invalid={invalid || undefined}
          dir="ltr"
          className="h-full min-w-0 flex-1 bg-transparent text-sm tabular-nums text-foreground outline-none placeholder:text-muted-foreground/60 focus-visible:outline-none"
        />
        {valid && (
          <Check
            aria-label="شماره معتبر است"
            className="size-4 shrink-0 text-success"
          />
        )}
      </div>

      <p
        id={hintId}
        aria-live="polite"
        className={cn(
          "min-h-5 text-[11px] leading-5 text-muted-foreground",
          invalid && "text-destructive",
        )}
      >
        {invalid
          ? "شماره باید با ۹ شروع شود و ۱۰ رقم داشته باشد."
          : operator
            ? `اپراتور: ${operator}`
            : "شماره را بدون صفر اول وارد کنید."}
      </p>
    </div>
  );
}

/*
نمونه استفاده:

<PhoneInput
  value={phone}
  onChange={(digits, valid) => setPhone(digits)}
/>
*/
