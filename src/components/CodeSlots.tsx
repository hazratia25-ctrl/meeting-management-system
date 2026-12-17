"use client";

import { useMemo, useState, type ChangeEvent, type CSSProperties, type SyntheticEvent } from "react";
import "./CodeSlots.css";
import { motion, useReducedMotion } from "motion/react";

type CodeSlotsProps = {
  id?: string;
  length?: number;
  value: string;
  onChange: (code: string) => void;
  onComplete?: (code: string) => void;
  mask?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  name?: string;
  autoComplete?: string;
  ariaLabel?: string;
  className?: string;
  slotSize?: number;
  gap?: number;
  status?: "idle" | "success" | "error";
  accent?: "default" | "coral";
};

export default function CodeSlots({
  id,
  length = 6,
  value,
  onChange,
  onComplete,
  mask = true,
  disabled = false,
  autoFocus = false,
  name = "password",
  autoComplete = "current-password",
  ariaLabel = "گذرواژه شش‌رقمی",
  className = "",
  slotSize = 42,
  gap = 5,
  status = "idle",
  accent = "default",
}: CodeSlotsProps) {
  const [focused, setFocused] = useState(false);
  const [active, setActive] = useState(0);
  const reduceMotion = useReducedMotion();
  const digits = useMemo(
    () => String(value ?? "").replace(/[^0-9]/g, "").slice(0, length),
    [value, length],
  );
  const slots = Array.from({ length }, (_, index) => digits[index] ?? "");

  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const next = event.target.value.replace(/[^0-9]/g, "").slice(0, length);
    onChange(next);
    setActive(Math.min(next.length, length - 1));
    if (next.length === length && digits.length !== length) onComplete?.(next);
  }

  function updateCaret(event: SyntheticEvent<HTMLInputElement>) {
    const position = event.currentTarget.selectionStart ?? digits.length;
    setActive(Math.min(position, length - 1));
  }

  return (
    <div
      className={`code-slots ${className}`}
      data-focused={focused ? "" : undefined}
      data-disabled={disabled ? "" : undefined}
      data-status={status !== "idle" ? status : undefined}
      data-accent={accent !== "default" ? accent : undefined}
      style={{
        width: length * slotSize + (length - 1) * gap + 10,
        "--cs-slot-size": `${slotSize}px`,
        "--cs-gap": `${gap}px`,
      } as CSSProperties}
      dir="ltr"
    >
      <input
        id={id}
        className="code-slots__input"
        type={mask ? "password" : "text"}
        name={name}
        value={digits}
        onChange={handleChange}
        onSelect={updateCaret}
        onClick={updateCaret}
        onKeyUp={updateCaret}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        inputMode="numeric"
        pattern={`[0-9]{${length}}`}
        minLength={length}
        maxLength={length}
        autoComplete={autoComplete}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        required
        disabled={disabled}
        spellCheck={false}
      />

      <div className="code-slots__cells" aria-hidden="true">
        {slots.map((digit, index) => (
          <span
            className="code-slots__slot"
            key={index}
            data-active={focused && active === index ? "" : undefined}
            data-filled={digit ? "" : undefined}
          >
            {digit ? (
              <motion.span
                key={`${index}-${digit}-${mask}`}
                className="code-slots__digit"
                initial={reduceMotion ? false : { opacity: 0, y: 8, scale: 0.88 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                transition={{
                  type: "spring",
                  duration: 0.32,
                  bounce: 0.2,
                  delay: reduceMotion ? 0 : index * 0.018,
                }}
              >
                {mask ? "•" : digit}
              </motion.span>
            ) : (
              <span className="code-slots__dash" />
            )}
          </span>
        ))}
      </div>

      {focused && !disabled && (
        <motion.span
          className="code-slots__caret"
          aria-hidden="true"
          initial={false}
          animate={{ left: `calc((100% / ${length}) * (${active} + 0.5))` }}
          transition={{ type: "spring", stiffness: 520, damping: 38 }}
        >
          <span />
        </motion.span>
      )}
    </div>
  );
}
