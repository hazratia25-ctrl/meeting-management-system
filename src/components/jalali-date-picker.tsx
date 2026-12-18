"use client";

import { useEffect, useState } from "react";
import { CalendarProvider } from "@/components/calendar/calendar-core";
import { MonthView } from "@/components/calendar/month-view";
import { dayKey } from "@/lib/calendar-utils";

type Props = { value: string; onChange: (value: string) => void; required?: boolean };

function parseDate(value: string) {
  return value ? new Date(value + "T12:00:00") : new Date();
}

export default function JalaliDatePicker({ value, onChange, required }: Props) {
  const [visibleMonth, setVisibleMonth] = useState(() => parseDate(value));
  useEffect(() => {
    if (value) setVisibleMonth(parseDate(value));
  }, [value]);

  const selectedLabel = value
    ? new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "full", timeZone: "UTC" }).format(new Date(value + "T12:00:00Z"))
    : "تاریخی انتخاب نشده است";

  return (
    <CalendarProvider timeZone="Asia/Tehran" secondary={null} weekend={[6]}>
      <div className="w-full min-w-0 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="inline-flex items-center gap-1 text-sm font-black text-[#1A3537]"><span aria-hidden="true" className="text-base text-[#C34D32]">*</span>تقویم</h3>
          <button type="button" onClick={() => { const today = new Date(); setVisibleMonth(today); onChange(dayKey(today)); }} className="min-h-8 rounded-lg bg-[#EEEFE3] px-3 py-1.5 text-[11px] font-bold text-[#17794F] transition hover:bg-[#E3EAD9]">انتخاب امروز</button>
        </div>
        <div className="min-w-0">
          <MonthView
            month={visibleMonth}
            onMonthChange={setVisibleMonth}
            events={[]}
            selected={value || undefined}
            onDayClick={(date) => onChange(dayKey(date))}
            fixedWeeks
            maxLanes={0}
          />
        </div>
        <div className="border-t border-[#E5ECE6] pt-2">
          <span className="text-xs text-[#68756D]" aria-live="polite">{selectedLabel}</span>
        </div>
      </div>
    </CalendarProvider>
  );
}
