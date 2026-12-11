"use client";

import { useEffect, useMemo, useState } from "react";
import { CalendarProvider } from "@/components/calendar/calendar-core";
import { MonthView } from "@/components/calendar/month-view";
import { OccasionsList } from "@/components/calendar/occasions-list";
import { dayKey } from "@/lib/calendar-utils";

type Props = { value: string; onChange: (value: string) => void; required?: boolean };

function parseDate(value: string) {
  return value ? new Date(value + "T12:00:00") : new Date();
}

export default function JalaliDatePicker({ value, onChange, required }: Props) {
  const selectedDate = useMemo(() => parseDate(value), [value]);
  const [visibleMonth, setVisibleMonth] = useState(() => parseDate(value));
  useEffect(() => {
    if (value) setVisibleMonth(parseDate(value));
  }, [value]);

  const selectedLabel = value
    ? new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "full", timeZone: "UTC" }).format(new Date(value + "T12:00:00Z"))
    : "تاریخی انتخاب نشده است";

  return (
    <CalendarProvider timeZone="Asia/Tehran" secondary="hijri" weekend={[6]}>
      <div className="space-y-3">
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(250px,.65fr)]">
          <section className="min-w-0 rounded-2xl border border-[#1A3537]/10 bg-white p-3 sm:p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-black text-[#1A3537]">تقویم شمسی</h3>
                <p className="mt-1 text-[11px] text-[#68756D]">جمعه‌ها، تعطیلات رسمی و مناسبت‌ها در تقویم مشخص شده‌اند.</p>
              </div>
              {required && <span className="text-[10px] font-bold text-[#C34D32]">انتخاب تاریخ الزامی است</span>}
            </div>
            <MonthView
              month={visibleMonth}
              onMonthChange={setVisibleMonth}
              events={[]}
              selected={value || undefined}
              onDayClick={(date) => onChange(dayKey(date))}
              fixedWeeks
              maxLanes={0}
            />
            <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#1A3537]/10 pt-3">
              <span className="text-xs text-[#68756D]" aria-live="polite">{selectedLabel}</span>
              <button type="button" onClick={() => { const today = new Date(); setVisibleMonth(today); onChange(dayKey(today)); }} className="rounded-lg bg-[#EEEFE3] px-3 py-2 text-xs font-bold text-[#17794F]">انتخاب امروز</button>
            </div>
          </section>
          <aside className="min-w-0 rounded-2xl border border-[#1A3537]/10 bg-white p-3 sm:p-4">
            <h3 className="mb-2 text-sm font-black text-[#1A3537]">تعطیلات و مناسبت‌های پیش‌رو</h3>
            <p className="mb-3 text-[11px] leading-5 text-[#68756D]">مناسبت‌های رسمی ایران با تاریخ شمسی و قمری؛ تاریخ قمری برخی مناسبت‌ها ممکن است تقریبی باشد.</p>
            <OccasionsList range="upcoming" limit={8} />
          </aside>
        </div>
        {!value && <p className="text-[11px] text-[#C34D32]" role="status">برای ادامه، یک روز را از تقویم انتخاب کنید.</p>}
      </div>
    </CalendarProvider>
  );
}
