"use client";

import { useMemo, useState } from "react";

type Props = { value: string; onChange: (value: string) => void; required?: boolean };

const weekdays = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];
const numbers = new Intl.NumberFormat("fa-IR");
const jalali = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric", month: "numeric", day: "numeric", timeZone: "UTC" });

function keyOf(date: Date) { return date.toISOString().slice(0, 10); }
function fromKey(value: string) { return new Date(value + "T12:00:00Z"); }
function numericPart(value: string | undefined) { return Number((value || "").replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))); }
function parts(date: Date) {
  const values = jalali.formatToParts(date);
  return {
    year: numericPart(values.find((part) => part.type === "year")?.value),
    month: numericPart(values.find((part) => part.type === "month")?.value),
    day: numericPart(values.find((part) => part.type === "day")?.value),
  };
}
function startOfMonth(date: Date) {
  const result = new Date(date);
  for (let i = 0; i < 32; i += 1) {
    if (parts(result).day === 1) return result;
    result.setUTCDate(result.getUTCDate() - 1);
  }
  return result;
}
function moveMonth(date: Date, direction: -1 | 1) {
  const probe = new Date(date);
  probe.setUTCDate(probe.getUTCDate() + (direction === 1 ? 35 : -1));
  return startOfMonth(probe);
}
function today() {
  const value = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return value;
}

export default function JalaliDatePicker({ value, onChange, required }: Props) {
  const [month, setMonth] = useState(() => startOfMonth(fromKey(value || today())));
  const days = useMemo(() => {
    const first = new Date(month);
    const offset = (first.getUTCDay() + 1) % 7;
    const start = new Date(first);
    start.setUTCDate(start.getUTCDate() - offset);
    return Array.from({ length: 42 }, (_, index) => {
      const date = new Date(start);
      date.setUTCDate(start.getUTCDate() + index);
      const dateParts = parts(date);
      const monthParts = parts(month);
      return { key: keyOf(date), day: dateParts.day, inMonth: dateParts.month === monthParts.month && dateParts.year === monthParts.year };
    });
  }, [month]);
  const label = new Intl.DateTimeFormat("fa-IR-u-ca-persian", { year: "numeric", month: "long", timeZone: "UTC" }).format(month);
  const selectedLabel = value ? new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "full", timeZone: "UTC" }).format(fromKey(value)) : "تاریخی انتخاب نشده است";

  return (
    <div>
      <input type="hidden" value={value} required={required} />
      <div className="rounded-2xl border border-[#1A3537]/15 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={() => setMonth((current) => moveMonth(current, -1))} className="rounded-lg border px-3 py-2 text-xs font-bold text-[#17794F]">ماه قبل</button>
          <strong className="text-sm">{label}</strong>
          <button type="button" onClick={() => setMonth((current) => moveMonth(current, 1))} className="rounded-lg border px-3 py-2 text-xs font-bold text-[#17794F]">ماه بعد</button>
        </div>
        <div className="mt-3 grid grid-cols-7 gap-1 text-center">
          {weekdays.map((day) => <span key={day} className="py-2 text-[10px] font-bold text-[#818169]">{day}</span>)}
          {days.map((day) => <button key={day.key} type="button" onClick={() => onChange(day.key)} aria-pressed={value === day.key}
            className={`aspect-square rounded-lg text-xs ${value === day.key ? "bg-[#17794F] font-black text-white" : day.inMonth ? "text-[#1A3537] hover:bg-[#EEEFE3]" : "text-[#B9B9AD] hover:bg-[#EEEFE3]"}`}>
            {numbers.format(day.day)}
          </button>)}
        </div>
        <div className="mt-3 flex items-center justify-between border-t pt-3 text-xs">
          <span className="text-[#818169]">{selectedLabel}</span>
          <button type="button" onClick={() => { const value = today(); onChange(value); setMonth(startOfMonth(fromKey(value))); }} className="font-bold text-[#17794F]">امروز</button>
        </div>
      </div>
    </div>
  );
}
