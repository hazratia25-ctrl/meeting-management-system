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

function dateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function tehranToday() {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tehran",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => Number(parts.find((item) => item.type === type)?.value);
  return new Date(part("year"), part("month") - 1, part("day"));
}

export default function MonthlyJalaliCalendar({
  selectedDate,
  onDateChange,
}: {
  selectedDate: string;
  onDateChange: (date: string) => void;
}) {
  const today = useMemo(() => tehranToday(), []);
  const initial = toJalali(today);
  const [cursor, setCursor] = useState({ year: initial.jy, month: initial.jm });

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
        key: dateKey(date),
      };
    });
  }, [cursor]);

  const selectedDateObject = useMemo(() => {
    const [year, month, day] = selectedDate.split("-").map(Number);
    return new Date(year, month - 1, day);
  }, [selectedDate]);
  const selectedOccasions = occasionsOn(selectedDateObject);
  const todayJalali = toJalali(today);

  const goToToday = () => {
    setCursor({ year: todayJalali.jy, month: todayJalali.jm });
    onDateChange(dateKey(today));
  };

  return (
    <article className="min-w-0 overflow-hidden rounded-[26px] border border-[#E0E9E2] bg-white shadow-[0_8px_28px_rgba(26,54,55,0.04)]">
      <header className="flex items-center justify-between gap-2 border-b border-[#E8EEE9] px-3 py-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2.5">
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#EAF4ED] text-[#187A4F]">
            <CalendarDays size={18} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-sm font-black text-[#1A3637]">تقویم</h2>
            <p className="mt-0.5 text-[10px] text-[#75837B]">تقویم شمسی و مناسبت‌های ایران</p>
          </div>
        </div>
        <button type="button" onClick={goToToday} className="inline-flex min-h-9 shrink-0 items-center rounded-lg border border-[#DCE8DF] bg-[#F7FAF7] px-3 text-[10px] font-bold text-[#187A4F] transition hover:bg-[#EAF4ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]">
          رفتن به امروز
        </button>
      </header>

      <div className="p-2.5 sm:p-3">
        <div className="flex min-h-[54px] items-center justify-between rounded-[15px] bg-gradient-to-l from-[#00543D] to-[#004C37] px-2.5 text-white shadow-[0_5px_13px_rgba(0,76,55,0.18)] sm:px-3">
          <button type="button" onClick={() => setCursor((value) => shiftMonth(value.year, value.month, -1))} aria-label="ماه قبل" className="inline-flex min-h-10 min-w-10 items-center justify-center gap-1 rounded-lg px-1 text-[10px] font-bold transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
            <ChevronRight size={16} aria-hidden="true" />
            <span className="hidden sm:inline">ماه قبل</span>
          </button>
          <h3 className="text-sm font-black tracking-tight sm:text-base">{JALALI_MONTHS[cursor.month - 1]} {faDigits(cursor.year)}</h3>
          <button type="button" onClick={() => setCursor((value) => shiftMonth(value.year, value.month, 1))} aria-label="ماه بعد" className="inline-flex min-h-10 min-w-10 items-center justify-center gap-1 rounded-lg px-1 text-[10px] font-bold transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
            <span className="hidden sm:inline">ماه بعد</span>
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
        </div>

        <div className="mt-2.5 grid grid-cols-7 gap-1 text-center">
          {JALALI_WEEKDAYS.map((weekday, index) => (
            <div key={weekday} className={`flex min-h-6 items-center justify-center text-[8px] font-extrabold sm:min-h-7 sm:text-[9px] ${index === 6 ? "text-[#C64236]" : "text-[#526A5D]"}`}>
              {weekday}
            </div>
          ))}
        </div>

        <div className="mt-1 grid grid-cols-7 gap-1" role="grid" aria-label={`تقویم ${JALALI_MONTHS[cursor.month - 1]} ${faDigits(cursor.year)}`}>
          {days.map((item) => {
            const selected = item.key === selectedDate;
            const label = formatJalali(item.date, { weekday: true });
            const occasionText = item.occasions.map((occasion) => occasion.title + (occasion.approximate ? " (تقریبی)" : "")).join("، ");
            const isHoliday = item.friday || item.holiday;
            return (
              <button
                key={item.key}
                type="button"
                role="gridcell"
                aria-selected={selected}
                aria-label={label + (occasionText ? "؛ " + occasionText : "")}
                title={occasionText || label}
                onClick={() => {
                  const target = toJalali(item.date);
                  setCursor({ year: target.jy, month: target.jm });
                  onDateChange(item.key);
                }}
                className={[
                  "relative flex aspect-square min-h-8 min-w-0 items-center justify-center rounded-[10px] text-[12px] font-extrabold tabular-nums transition duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-1 sm:rounded-[12px] sm:text-[13px]",
                  !item.inMonth ? "border border-[#F0F1EF] bg-[#FAFBFA] text-[#A8AAA5]" : "border border-[#F0F1EF] bg-[#F5F6F5] text-[#003F31] hover:border-[#C8DED5] hover:bg-[#EAF4EF]",
                  isHoliday && item.inMonth ? "border-[#F8E8DF] bg-[#FFF1E9] text-[#C64236] hover:border-[#F0CBBD] hover:bg-[#FFE8DC]" : "",
                  selected ? (isHoliday ? "border-[#B33B33] bg-[#C94B43] text-white shadow-[0_4px_9px_rgba(165,49,43,0.20)] hover:bg-[#C94B43] hover:text-white" : "border-[#004C37] bg-[#00543D] text-white shadow-[0_4px_9px_rgba(0,76,55,0.24)] hover:bg-[#00543D] hover:text-white") : "",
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

        <div className="mt-2.5 rounded-xl border border-[#E7EEE8] bg-[#FAFCFA] px-3 py-2">
          <p className="text-[10px] font-extrabold text-[#315B48]">{formatJalali(selectedDateObject, { weekday: true })}</p>
          {selectedOccasions.length > 0 ? (
            <ul className="mt-1 space-y-0.5">
              {selectedOccasions.map((occasion) => (
                <li key={occasion.title} className={`text-[9px] leading-5 ${occasion.holiday ? "font-bold text-[#C45139]" : "text-[#65766B]"}`}>
                  {occasion.title}{occasion.approximate ? " (تقریبی)" : ""}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-0.5 text-[9px] leading-5 text-[#849188]">مناسبتی برای این روز ثبت نشده است.</p>
          )}
        </div>
      </div>
    </article>
  );
}
