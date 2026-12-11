"use client";

import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Schedule = { id: string; schedule_date: string; program_name: string; program_time: string; status: string };
type Contact = { id: string; display_name: string; avatar_path: string | null; phone: string | null; internal_extension: string | null; eitaa_id: string | null };

const persianDate = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  year: "numeric", month: "numeric", day: "numeric", timeZone: "UTC",
});
const persianNumber = new Intl.NumberFormat("fa-IR");
const weekDays = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];

function dateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}
function dateFromKey(value: string) {
  return new Date(value + "T12:00:00Z");
}
function numericPart(value: string | undefined) { return Number((value || "").replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit)))); }
function persianParts(date: Date) {
  const parts = persianDate.formatToParts(date);
  return {
    year: numericPart(parts.find((part) => part.type === "year")?.value),
    month: numericPart(parts.find((part) => part.type === "month")?.value),
    day: numericPart(parts.find((part) => part.type === "day")?.value),
  };
}
function monthStart(date: Date) {
  const cursor = new Date(date);
  for (let i = 0; i < 32; i += 1) {
    if (persianParts(cursor).day === 1) return cursor;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }
  return date;
}
function shiftMonth(start: Date, direction: -1 | 1) {
  const probe = new Date(start);
  probe.setUTCDate(probe.getUTCDate() + (direction === 1 ? 35 : -1));
  return monthStart(probe);
}
function todayTehran() {
  const value = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  return value;
}
function persianLongDate(value: string) {
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    dateStyle: "full", timeZone: "UTC",
  }).format(dateFromKey(value));
}

export default function PublicInfo() {
  const [selected, setSelected] = useState(todayTehran);
  const [visibleMonth, setVisibleMonth] = useState(() => monthStart(dateFromKey(todayTehran())));
  const [schedules, setSchedules] = useState<Schedule[]>([]);
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const supabase = createClient();
    let alive = true;
    (async () => {
      const [{ data: scheduleData }, { data: contactData }] = await Promise.all([
        supabase.from("public_schedules").select("id,schedule_date,program_name,program_time,status")
          .eq("is_published", true).order("schedule_date").order("program_time"),
        supabase.from("public_contacts").select("id,display_name,avatar_path,phone,internal_extension,eitaa_id")
          .eq("is_published", true).order("display_name"),
      ]);
      if (alive) {
        setSchedules((scheduleData || []) as Schedule[]);
        setContacts((contactData || []) as Contact[]);
        setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  const calendarDays = useMemo(() => {
    const first = new Date(visibleMonth);
    const offset = (first.getUTCDay() + 1) % 7;
    const start = new Date(first);
    start.setUTCDate(start.getUTCDate() - offset);
    return Array.from({ length: 42 }, (_, index) => {
      const day = new Date(start);
      day.setUTCDate(start.getUTCDate() + index);
      return { key: dateKey(day), day: persianParts(day).day, inMonth: persianParts(day).month === persianParts(visibleMonth).month && persianParts(day).year === persianParts(visibleMonth).year };
    });
  }, [visibleMonth]);

  const selectedSchedules = useMemo(
    () => schedules.filter((schedule) => schedule.schedule_date === selected),
    [schedules, selected],
  );
  const monthLabel = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    year: "numeric", month: "long", timeZone: "UTC",
  }).format(visibleMonth);

  function chooseDate(value: string) {
    setSelected(value);
    setVisibleMonth(monthStart(dateFromKey(value)));
  }

  return (
    <>
      <section className="bg-[#FFFAF0] px-6 py-20 lg:px-10">
        <div className="mx-auto grid max-w-7xl gap-10 lg:grid-cols-[.9fr_1.1fr]">
          <div>
            <p className="text-sm font-bold text-[#17794F]">تقویم برنامه‌ها</p>
            <h2 className="mt-3 text-3xl font-black">برنامه کاری مدیرکل</h2>
            <p className="mt-3 text-sm leading-8 text-[#6B7280]">روز موردنظر را در تقویم شمسی انتخاب کنید تا برنامه‌های اعلام‌شده همان روز نمایش داده شود.</p>
            <div className="mt-7 rounded-3xl border border-[#1A3537]/10 bg-white p-5 sm:p-6">
              <div className="flex items-center justify-between gap-3">
                <button type="button" onClick={() => setVisibleMonth((month) => shiftMonth(month, -1))} aria-label="ماه قبل" className="rounded-xl border border-[#1A3537]/10 px-3 py-2 text-[#17794F] hover:bg-[#EEEFE3]">ماه قبل</button>
                <h3 className="font-black">{monthLabel}</h3>
                <button type="button" onClick={() => setVisibleMonth((month) => shiftMonth(month, 1))} aria-label="ماه بعد" className="rounded-xl border border-[#1A3537]/10 px-3 py-2 text-[#17794F] hover:bg-[#EEEFE3]">ماه بعد</button>
              </div>
              <div className="mt-5 grid grid-cols-7 gap-1 text-center">
                {weekDays.map((day) => <span key={day} className="py-2 text-[11px] font-bold text-[#818169] sm:text-xs">{day}</span>)}
                {calendarDays.map((day) => {
                  const hasSchedule = schedules.some((schedule) => schedule.schedule_date === day.key);
                  const isSelected = selected === day.key;
                  return (
                    <button key={day.key} type="button" onClick={() => chooseDate(day.key)}
                      aria-pressed={isSelected}
                      className={`relative mx-auto flex aspect-square w-full max-w-11 items-center justify-center rounded-xl text-sm transition ${isSelected ? "bg-[#17794F] font-black text-white" : day.inMonth ? "text-[#1A3537] hover:bg-[#EEEFE3]" : "text-[#B9B9AD] hover:bg-[#EEEFE3]"}`}>
                      {persianNumber.format(day.day)}
                      {hasSchedule && <span className={`absolute bottom-1 h-1 w-1 rounded-full ${isSelected ? "bg-white" : "bg-[#F36241]"}`} />}
                    </button>
                  );
                })}
              </div>
              <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[#1A3537]/10 pt-4 text-xs text-[#818169]">
                <span><span className="ml-1 inline-block h-2 w-2 rounded-full bg-[#F36241]" />دارای برنامه</span>
                <button type="button" onClick={() => chooseDate(todayTehran())} className="font-bold text-[#17794F]">رفتن به امروز</button>
              </div>
            </div>
          </div>
          <div className="rounded-3xl border border-[#1A3537]/10 bg-white p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div><h3 className="font-black">برنامه‌های این روز</h3><p className="mt-1 text-xs text-[#818169]">{persianLongDate(selected)}</p></div>
              <span className="rounded-full bg-[#EEEFE3] px-3 py-1 text-xs font-bold text-[#17794F]">{persianNumber.format(selectedSchedules.length)} برنامه</span>
            </div>
            {loading ? <p className="py-10 text-center text-sm text-[#818169]">در حال دریافت برنامه‌ها…</p>
              : selectedSchedules.length === 0 ? <p className="py-10 text-center text-sm text-[#818169]">برای این روز برنامه عمومی ثبت نشده است.</p>
              : <div className="mt-5 space-y-3">{selectedSchedules.map((item) => (
                <article key={item.id} className="flex items-center justify-between gap-4 rounded-2xl bg-[#FFFAF0] p-4">
                  <div><h4 className="font-bold">{item.program_name}</h4><p className="mt-1 text-xs text-[#818169]">{item.status}</p></div>
                  <time className="rounded-xl bg-[#17794F] px-3 py-2 text-sm font-bold text-white" dir="ltr">{item.program_time.slice(0, 5)}</time>
                </article>
              ))}</div>}
          </div>
        </div>
      </section>
      <section className="bg-[#EEEFE3] px-6 py-20 lg:px-10">
        <div className="mx-auto max-w-7xl">
          <p className="text-sm font-bold text-[#17794F]">راه‌های ارتباطی</p>
          <h2 className="mt-3 text-3xl font-black">کارشناسان پیگیری</h2>
          <p className="mt-3 text-sm leading-8 text-[#6B7280]">اطلاعات تماس افرادی که انتشار عمومی اطلاعات خود را تأیید کرده‌اند.</p>
          {loading ? <p className="py-10 text-sm text-[#818169]">در حال دریافت اطلاعات…</p>
            : contacts.length === 0 ? <p className="mt-6 rounded-2xl border border-dashed border-[#1A3537]/20 p-8 text-center text-sm text-[#818169]">اطلاعات تماس عمومی هنوز ثبت نشده است.</p>
            : <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">{contacts.map((contact) => (
              <article key={contact.id} className="rounded-2xl border border-[#1A3537]/10 bg-[#FFFAF0] p-5">
                <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-full bg-[#1A3537] font-black text-white">{contact.display_name.slice(0, 1)}</span><h3 className="font-black">{contact.display_name}</h3></div>
                <div className="mt-4 space-y-2 text-sm text-[#6B7280]">
                  {contact.phone && <p>تلفن: <b dir="ltr">{contact.phone}</b></p>}
                  {contact.internal_extension && <p>داخلی: <b dir="ltr">{contact.internal_extension}</b></p>}
                  {contact.eitaa_id && <p>ایتا: <b dir="ltr">{contact.eitaa_id}</b></p>}
                </div>
              </article>
            ))}</div>}
        </div>
      </section>
    </>
  );
}
