"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, CalendarDays } from "lucide-react";
import { JALALI_MONTHS, JALALI_WEEKDAYS, jalaliMonthLength, jalaliWeekday, toGregorian, toJalali, formatJalali } from "@/lib/jalali";
import { occasionsOn } from "@/lib/iran-holidays";

const faDigits = (value: number | string) =>
  String(value).replace(/\d/g, (digit) => "۰۱۲۳۴۵۶۷۸۹"[Number(digit)]);

function shiftMonth(year: number, month: number, amount: number) {
  const index = year * 12 + month - 1 + amount;
  return { year: Math.floor(index / 12), month: ((index % 12) + 12) % 12 + 1 };
}

export default function MonthlyJalaliCalendar() {
  const today = useMemo(() => {
    const parts = new Intl.DateTimeFormat("en-US-u-ca-gregory", {
      timeZone: "Asia/Tehran",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(new Date());
    const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
    return new Date(part("year"), part("month") - 1, part("day"));
  }, []);
  const initial = toJalali(today);
  const [cursor, setCursor] = useState({ year: initial.jy, month: initial.jm });
  const [selectedDate, setSelectedDate] = useState(() => new Date(today.getFullYear(), today.getMonth(), today.getDate()));

  const days = useMemo(() => {
    const first = toGregorian(cursor.year, cursor.month, 1);
    const offset = jalaliWeekday(first);
    const length = jalaliMonthLength(cursor.year, cursor.month);
    return Array.from({ length: Math.ceil((offset + length) / 7) * 7 }, (_, index) => {
      const date = new Date(first.getFullYear(), first.getMonth(), first.getDate() - offset + index);
      const jalali = toJalali(date);
      const occasions = occasionsOn(date);
      return {
        date,
        day: jalali.jd,
        inMonth: jalali.jy === cursor.year && jalali.jm === cursor.month,
        friday: jalaliWeekday(date) === 6,
        holiday: occasions.some((occasion) => occasion.holiday),
        occasions,
        key: `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`,
      };
    });
  }, [cursor]);

  const selectedOccasions = occasionsOn(selectedDate);
  const selectedKey = `${selectedDate.getFullYear()}-${selectedDate.getMonth() + 1}-${selectedDate.getDate()}`;
  const selectedJalali = toJalali(selectedDate);

  return (
    <article className="min-w-0 overflow-hidden rounded-[26px] border border-[#E0E9E2] bg-white shadow-[0_8px_28px_rgba(26,54,55,0.04)]">
      <header className="flex items-center justify-between gap-3 border-b border-[#E8EEE9] px-4 py-4 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF4ED] text-[#187A4F]">
            <CalendarDays size={19} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-black text-[#1A3637]">تقویم</h2>
            <p className="mt-1 text-[11px] text-[#75837B]">تقویم شمسی و مناسبت‌های ایران</p>
          </div>
        </div>
      </header>

      <div className="p-3 sm:p-4">
        <div className="flex min-h-[62px] items-center justify-between rounded-[17px] bg-[#005B43] px-3 text-white shadow-[0_8px_18px_rgba(0,91,67,0.16)] sm:px-4">
          <button type="button" onClick={() => setCursor((value) => shiftMonth(value.year, value.month, 1))} aria-label="ماه بعد" className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-bold transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
            <ChevronLeft size={17} aria-hidden="true" />
            <span className="hidden sm:inline">ماه بعد</span>
          </button>
          <h3 className="text-base font-black tracking-tight sm:text-lg">{JALALI_MONTHS[cursor.month - 1]} {faDigits(cursor.year)}</h3>
          <button type="button" onClick={() => setCursor((value) => shiftMonth(value.year, value.month, -1))} aria-label="ماه قبل" className="inline-flex min-h-11 min-w-11 items-center justify-center gap-1 rounded-xl px-1 text-[10px] font-bold transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
            <span className="hidden sm:inline">ماه قبل</span>
            <ChevronRight size={17} aria-hidden="true" />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-7 gap-1 text-center">
          {JALALI_WEEKDAYS.map((weekday, index) => (
            <div key={weekday} className={`flex min-h-7 items-center justify-center text-[9px] font-extrabold sm:text-[10px] ${index === 6 ? "text-[#C94D45]" : "text-[#526A5D]"}`}>
              {weekday}
            </div>
          ))}
        </div>

        <div className="mt-1 grid grid-cols-7 gap-1" role="grid" aria-label={`تقویم ${JALALI_MONTHS[cursor.month - 1]} ${faDigits(cursor.year)}`}>
          {days.map((item) => {
            const selected = item.key === selectedKey;
            const label = formatJalali(item.date, { weekday: true });
            const occasionText = item.occasions.map((occasion) => occasion.title + (occasion.approximate ? " (تقریبی)" : "")).join("، ");
            return (
              <button
                key={item.key}
                type="button"
                role="gridcell"
                aria-selected={selected}
                aria-label={label + (occasionText ? "؛ " + occasionText : "")}
                title={occasionText || label}
                onClick={() => setSelectedDate(item.date)}
                className={[
                  "relative flex aspect-square min-h-9 min-w-0 items-center justify-center rounded-[12px] text-[13px] font-extrabold tabular-nums transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-1 sm:rounded-[14px] sm:text-sm",
                  !item.inMonth ? "text-[#C7D0CA] bg-[#FAFBFA]" : "bg-[#F4F5F4] text-[#174E3B] hover:bg-[#E7F1EA]",
                  (item.friday || item.holiday) && item.inMonth ? "bg-[#FFF0EA] text-[#C94D45]" : "",
                  selected ? "bg-[#C94D45] text-white shadow-[0_5px_12px_rgba(201,77,69,0.22)] hover:bg-[#B9443E] hover:text-white" : "",
                  !item.inMonth && selected ? "text-white" : "",
                ].join(" ")}
              >
                {faDigits(item.day)}
                {item.occasions.length > 0 && item.inMonth && (
                  <span className={`absolute bottom-1 h-1 w-1 rounded-full ${selected ? "bg-white" : item.holiday ? "bg-[#C94D45]" : "bg-[#187A4F]"}`} aria-hidden="true" />
                )}
              </button>
            );
          })}
        </div>

        <div className="mt-3 rounded-xl border border-[#E7EEE8] bg-[#FAFCFA] px-3 py-2.5">
          <p className="text-[11px] font-extrabold text-[#315B48]">{formatJalali(selectedDate, { weekday: true })}</p>
          {selectedOccasions.length > 0 ? (
            <ul className="mt-1 space-y-1">
              {selectedOccasions.map((occasion) => (
                <li key={occasion.title} className={`text-[10px] leading-5 ${occasion.holiday ? "font-bold text-[#C45139]" : "text-[#65766B]"}`}>
                  {occasion.title}{occasion.approximate ? " (تقریبی)" : ""}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-[10px] leading-5 text-[#849188]">مناسبتی برای این روز ثبت نشده است.</p>
          )}
          <button type="button" onClick={() => { setCursor({ year: initial.jy, month: initial.jm }); setSelectedDate(today); }} className="mt-2 min-h-8 rounded-lg px-2 text-[10px] font-bold text-[#187A4F] transition hover:bg-[#EAF4ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]">
            رفتن به امروز
          </button>
        </div>
      </div>
    </article>
  );
}
