"use client";

import { useAlertMessages } from "@/components/system-alerts";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import JalaliDatePicker from "@/components/jalali-date-picker";
import { TimePicker } from "@/components/ui/time-picker";
import {
  CalendarDays,
  CalendarPlus,
  Clock3,
  FileText,
  Globe2,
  CircleHelp,
  LoaderCircle,
  MapPin,
  Plus,
  Send,
  Trash2,
  Users,
} from "lucide-react";

type MeetingConflict = { id: string; subject: string; start_time: string; end_time: string };
type MeetingDraft = { meeting_date: string; start_time: string; end_time: string; subject: string; location: string | null; description: string | null; is_public: boolean; guest_names: string[] };
type CreateMeetingResult = { created: boolean; requires_confirmation?: boolean; id?: string; status?: string; conflicts?: MeetingConflict[] };

const inputClass =
  "mt-2 min-h-12 w-full rounded-xl border border-[#DCE5DE] bg-white px-4 py-3 text-base font-normal text-[#1A3637] outline-none transition placeholder:text-[#9AA69E] hover:border-[#B9CDBF] focus:border-[#187A4F] focus:ring-4 focus:ring-[#187A4F]/10";

function SectionHeading({
  icon: Icon,
  title,
  description,
  id,
}: {
  icon: typeof CalendarDays;
  title: string;
  description: string;
  id: string;
}) {
  return (
    <div className="mb-5 flex items-start gap-3">
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#187A4F]">
        <Icon size={19} strokeWidth={1.9} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <h2 id={id} className="text-base font-black text-[#1A3637]">{title}</h2>
        <p className="mt-1 text-xs leading-6 text-[#78857C]">{description}</p>
      </div>
    </div>
  );
}

export default function NewMeetingPage() {
  const router = useRouter();
  const [subject, setSubject] = useState("");
  const [location, setLocation] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [description, setDescription] = useState("");
  const [publishPublicly, setPublishPublicly] = useState(true);
  const [guests, setGuests] = useState<string[]>([""]);
  const [busy, setBusy] = useState(false);
  const [overlapConflicts, setOverlapConflicts] = useState<MeetingConflict[]>([]);
  const [pendingDraft, setPendingDraft] = useState<MeetingDraft | null>(null);
  const [requestInfoOpen, setRequestInfoOpen] = useState(false);
  const [publicInfoOpen, setPublicInfoOpen] = useState(false);
  const { setError, setMessage } = useAlertMessages();

  function changeGuest(index: number, value: string) {
    setGuests((current) => current.map((guest, i) => (i === index ? value : guest)));
  }

  async function persistMeeting(draft: MeetingDraft, allowOverlap: boolean) {
    setBusy(true);
    setError("");
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      setBusy(false);
      router.replace("/login");
      return;
    }

    const { data, error: createError } = await supabase.rpc("create_meeting_with_overlap_check", {
      p_meeting_date: draft.meeting_date,
      p_start_time: draft.start_time,
      p_end_time: draft.end_time,
      p_subject: draft.subject,
      p_location: draft.location,
      p_description: draft.description,
      p_is_public: draft.is_public,
      p_allow_overlap: allowOverlap,
    });

    if (createError) {
      setError(createError.message || "ثبت جلسه انجام نشد.");
      setBusy(false);
      return;
    }

    const result = data as CreateMeetingResult;
    if (result.requires_confirmation && !result.created) {
      setPendingDraft(draft);
      setOverlapConflicts(result.conflicts || []);
      setBusy(false);
      return;
    }
    if (!result.created || !result.id) {
      setError("نتیجه ثبت جلسه از سرور دریافت نشد؛ لطفاً دوباره تلاش کنید.");
      setBusy(false);
      return;
    }

    const guestRows = draft.guest_names
      .map((name) => name.trim())
      .filter(Boolean)
      .map((guest_name) => ({ meeting_id: result.id!, guest_name }));

    if (guestRows.length) {
      const { error: guestError } = await supabase.from("meeting_guests").insert(guestRows);
      if (guestError) {
        setError("جلسه ثبت شد، اما ثبت مهمانان با خطا مواجه شد. شناسه جلسه: " + result.id);
        setBusy(false);
        return;
      }
    }

    const confirmedOverlap = allowOverlap && (result.conflicts?.length || 0) > 0;
    setPendingDraft(null);
    setOverlapConflicts([]);
    setError("");
    const successMessage =
      result.status === "scheduled"
        ? "جلسه با موفقیت ثبت، تأیید و برنامه‌ریزی شد."
        : draft.is_public
          ? "درخواست جلسه ثبت شد؛ پس از تأیید، موضوع و زمان آن در تقویم عمومی نمایش داده می‌شود."
          : "درخواست جلسه با موفقیت ثبت شد.";
    setMessage(confirmedOverlap ? successMessage + " ثبت با تأیید شما و با وجود تداخل انجام شد." : successMessage);
    setBusy(false);
    router.replace("/dashboard");
    router.refresh();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!date) {
      setError("لطفاً تاریخ جلسه را از تقویم شمسی انتخاب کنید.");
      return;
    }
    if (!time) {
      setError("لطفاً ساعت شروع جلسه را انتخاب کنید.");
      return;
    }
    if (!endTime) {
      setError("لطفاً ساعت پایان جلسه را انتخاب کنید.");
      return;
    }
    if (endTime <= time) {
      setError("ساعت پایان باید بعد از ساعت شروع باشد.");
      return;
    }

    const draft: MeetingDraft = {
      meeting_date: date,
      start_time: time,
      end_time: endTime,
      subject: subject.trim(),
      location: location.trim() || null,
      description: description.trim() || null,
      is_public: publishPublicly,
      guest_names: guests,
    };
    await persistMeeting(draft, false);
  }

  return (
    <main dir="rtl" className="min-h-screen bg-[#F7F9F7] px-4 py-6 text-[#1A3637] sm:px-6 sm:py-8 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="relative overflow-hidden rounded-[24px] border border-[#E5ECE6] bg-white px-4 py-3 shadow-[0_8px_28px_rgba(26,54,55,0.045)] sm:px-5 sm:py-4">
          <div className="pointer-events-none absolute -left-12 -top-20 h-36 w-36 rounded-full bg-[#EAF3ED] blur-3xl" />
          <div className="relative flex flex-wrap items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#187A4F] ring-1 ring-[#187A4F]/10">
              <CalendarPlus size={21} strokeWidth={1.8} aria-hidden="true" />
            </div>
            <div className="inline-flex min-w-0 items-center gap-2">
              <button type="button" aria-label="راهنمای تأیید درخواست جلسه" aria-expanded={requestInfoOpen} onClick={() => setRequestInfoOpen((open) => !open)} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#187A4F] transition hover:bg-[#EAF3ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]">
                <CircleHelp size={21} />
              </button>
              <h1 className="whitespace-nowrap text-xl font-black tracking-tight text-[#1A3637] sm:text-2xl">ثبت درخواست جلسه</h1>
              
            </div>
            {requestInfoOpen && <p dir="rtl" role="note" className="min-w-[240px] flex-1 text-xs leading-6 text-[#52645D]">جلسه ثبت‌شده توسط مدیرکل یا کارشناس مسئول به‌صورت خودکار تأیید و برنامه‌ریزی می‌شود؛ درخواست سایر کاربران برای بررسی ارسال خواهد شد.</p>}
          </div>
        </header>

        <form onSubmit={submit} className="mt-5 space-y-5">
          <section aria-labelledby="meeting-details-heading" className="rounded-2xl border border-[#E3EBE4] bg-white p-4 shadow-[0_5px_22px_rgba(26,54,55,0.035)] sm:p-6">
            <SectionHeading
              icon={FileText}
              title="مشخصات جلسه"
              description="موضوع و اطلاعات پایه جلسه را وارد کنید."
              id="meeting-details-heading"
            />
            
            <div className="grid gap-4 md:grid-cols-2">
              <label htmlFor="meeting-subject" className="block text-sm font-bold text-[#344C3D]">
                موضوع جلسه <span className="text-[#C45C3C]" aria-hidden="true">*</span>
                <input
                  id="meeting-subject"
                  required
                  maxLength={300}
                  value={subject}
                  onChange={(event) => setSubject(event.target.value)}
                  placeholder="موضوع یا عنوان جلسه را بنویسید"
                  className={inputClass}
                />
              </label>

              <label htmlFor="meeting-location" className="block text-sm font-bold text-[#344C3D]">
                <span className="inline-flex items-center gap-2">
                  <MapPin size={15} className="text-[#187A4F]" aria-hidden="true" />
                  مکان برگزاری
                </span>
                <input
                  id="meeting-location"
                  maxLength={300}
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                  placeholder="برای مثال: سالن جلسات معاونت"
                  className={inputClass}
                />
              </label>

              <label htmlFor="meeting-description" className="block text-sm font-bold text-[#344C3D] md:col-span-2">
                <span className="inline-flex items-center gap-2">
                  <FileText size={15} className="text-[#187A4F]" aria-hidden="true" />
                  توضیحات
                </span>
                <textarea
                  id="meeting-description"
                  rows={3}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  placeholder="توضیحات تکمیلی یا دستور جلسه (اختیاری)"
                  className="mt-2 min-h-28 w-full resize-y rounded-xl border border-[#DCE5DE] bg-white px-4 py-3 text-base font-normal text-[#1A3637] outline-none transition placeholder:text-[#9AA69E] hover:border-[#B9CDBF] focus:border-[#187A4F] focus:ring-4 focus:ring-[#187A4F]/10"
                />
              </label>
            </div>
          </section>

          <section aria-labelledby="meeting-schedule-heading" className="rounded-2xl border border-[#E3EBE4] bg-white p-4 shadow-[0_5px_22px_rgba(26,54,55,0.035)] sm:p-6">
            <SectionHeading
              icon={CalendarDays}
              title="زمان‌بندی جلسه"
              description="تاریخ و بازه زمانی برگزاری را مشخص کنید."
              id="meeting-schedule-heading"
            />
            
            <div className="grid min-w-0 gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(260px,0.65fr)]">
              <div className="min-w-0 rounded-2xl border border-[#E6EDE7] bg-[#FAFCFA] p-3 sm:p-4">
                <JalaliDatePicker value={date} onChange={setDate} required />
              </div>

              <div className="grid content-start gap-3 sm:grid-cols-2 lg:grid-cols-1">
                <div className="rounded-2xl border border-[#E6EDE7] bg-[#FAFCFA] p-4">
                  <label htmlFor="meeting-start-time" className="flex cursor-pointer items-center gap-2 text-sm font-bold text-[#344C3D]">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EAF3ED] text-[#187A4F]">
                      <Clock3 size={16} aria-hidden="true" />
                    </span>
                    <span>ساعت شروع <span className="text-[#C45C3C]" aria-hidden="true">*</span></span>
                  </label>
                  <div className="mt-3">
                    <TimePicker
                      id="meeting-start-time"
                      value={time || null}
                      onChange={(value) => setTime(value || "")}
                      step={5}
                      onMinuteComplete={() => document.getElementById("meeting-end-time")?.focus()}
                      className="w-full"
                    />
                  </div>
                  <p className="mt-2 text-[11px] leading-5 text-[#849087]">زمان آغاز جلسه را انتخاب کنید.</p>
                </div>

                <div className="rounded-2xl border border-[#E6EDE7] bg-[#FAFCFA] p-4">
                  <label htmlFor="meeting-end-time" className="flex cursor-pointer items-center gap-2 text-sm font-bold text-[#344C3D]">
                    <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#FFF1EB] text-[#C45C3C]">
                      <Clock3 size={16} aria-hidden="true" />
                    </span>
                    <span>ساعت پایان <span className="text-[#C45C3C]" aria-hidden="true">*</span></span>
                  </label>
                  <div className="mt-3">
                    <TimePicker
                      id="meeting-end-time"
                      value={endTime || null}
                      min={time || undefined}
                      onChange={(value) => setEndTime(value || "")}
                      step={5}
                      className="w-full"
                    />
                  </div>
                  <p className="mt-2 text-[11px] leading-5 text-[#849087]">باید بعد از ساعت شروع باشد.</p>
                </div>
              </div>
            </div>
          </section>

          <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
          <section aria-labelledby="meeting-guests-heading" className="rounded-2xl border border-[#E3EBE4] bg-white p-4 shadow-[0_5px_22px_rgba(26,54,55,0.035)] sm:p-6">
            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <SectionHeading
                icon={Users}
                title="مهمانان جلسه"
                description="نام افراد حاضر در جلسه را اضافه کنید."
                id="meeting-guests-heading"
              />
              <button
                type="button"
                onClick={() => setGuests((current) => [...current, ""])}
                className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-xl border border-[#CFE0D3] bg-[#F2F7F3] px-4 text-xs font-bold text-[#187A4F] transition hover:border-[#187A4F]/40 hover:bg-[#EAF3ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2"
              >
                <Plus size={16} aria-hidden="true" />
                افزودن مهمان
              </button>
            </div>
            
            <div className="grid gap-3 md:grid-cols-2">
              {guests.map((guest, index) => (
                <div key={index} className="flex min-w-0 items-center gap-2 rounded-xl border border-[#E8EEE9] bg-[#FAFCFA] p-2">
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white text-xs font-bold text-[#718078] ring-1 ring-[#E5ECE6]">
                    {(index + 1).toLocaleString("fa-IR")}
                  </span>
                  <input
                    value={guest}
                    onChange={(event) => changeGuest(index, event.target.value)}
                    aria-label={"نام مهمان " + (index + 1)}
                    placeholder={"نام مهمان " + (index + 1)}
                    className="min-h-11 min-w-0 flex-1 bg-transparent px-2 text-base text-[#1A3637] outline-none placeholder:text-[#9AA69E] focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#187A4F]/35"
                  />
                  {guests.length > 1 && (
                    <button
                      type="button"
                      onClick={() => setGuests((current) => current.filter((_, i) => i !== index))}
                      aria-label={"حذف مهمان " + (index + 1)}
                      title="حذف مهمان"
                      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[#B9573A] transition hover:bg-[#FFF1EB] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C45C3C]"
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          <div className="flex flex-col items-stretch gap-3 lg:pt-0">
            <div className="relative w-full rounded-2xl border border-[#D9E7DC] bg-[#F2F7F3] p-3 transition hover:border-[#BBD3C1]">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white text-[#187A4F] ring-1 ring-[#DCE8DF]"><Globe2 size={19} aria-hidden="true" /></span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <label htmlFor="meeting-public" className="cursor-pointer text-sm font-black text-[#1A3637]">انتشار عمومی در تقویم صفحه اصلی</label>
                    <span className="rounded-full bg-[#E0EEE3] px-2 py-1 text-[10px] font-bold text-[#187A4F]">اختیاری</span>
                    <button type="button" aria-label="توضیح انتشار عمومی" aria-expanded={publicInfoOpen} onClick={() => setPublicInfoOpen((open) => !open)} className="inline-flex h-7 w-7 items-center justify-center rounded-full text-[#187A4F] hover:bg-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]"><CircleHelp size={16}/></button>
                  </div>
                </div>
                <input id="meeting-public" type="checkbox" checked={publishPublicly} onChange={(event) => setPublishPublicly(event.target.checked)} className="h-5 w-5 shrink-0 cursor-pointer accent-[#187A4F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2" />
              </div>
              {publicInfoOpen && <div role="note" className="mt-3 rounded-xl border border-[#DCE8DF] bg-white p-3 text-xs leading-6 text-[#52645D]">
                با فعال‌کردن این گزینه، موضوع، تاریخ، ساعت و وضعیت جلسه پس از تأیید نهایی در تقویم عمومی نمایش داده می‌شود. مهمانان و توضیحات جلسه منتشر نمی‌شوند.
              </div>}
            </div>
            <button type="submit" disabled={busy} className="inline-flex min-h-12 w-full shrink-0 items-center justify-center gap-2 rounded-xl bg-[#187A4F] px-6 py-3.5 text-sm font-bold text-white shadow-sm shadow-[#187A4F]/15 transition hover:-translate-y-0.5 hover:bg-[#126641] hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-60 disabled:hover:translate-y-0">
              {busy ? <LoaderCircle size={17} className="animate-spin" aria-hidden="true" /> : <Send size={16} aria-hidden="true" />}
              {busy ? "در حال ثبت…" : "ثبت و ارسال درخواست جلسه"}
            </button>
          </div>
          </div>

          {pendingDraft && (
            <div className="fixed inset-0 z-[160] flex items-center justify-center bg-[#102728]/60 p-4 backdrop-blur-[2px]" role="presentation">
              <section role="alertdialog" aria-modal="true" aria-labelledby="meeting-overlap-title" aria-describedby="meeting-overlap-description" dir="rtl" className="w-full max-w-xl rounded-2xl border border-[#E8D8C6] bg-white p-5 shadow-2xl sm:p-6">
                <div className="flex items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#FFF1E8] text-[#C45C3C]">
                    <Clock3 size={21} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <h2 id="meeting-overlap-title" className="text-base font-black text-[#1A3637]">تداخل زمانی با برنامه‌های ثبت‌شده</h2>
                    <p id="meeting-overlap-description" className="mt-2 text-sm leading-7 text-[#68756D]">
                      بازه زمانی انتخاب‌شده با برنامه‌های زیر تداخل دارد. برای ثبت جلسه با وجود این تداخل، تأیید کنید؛ در غیر این صورت انصراف دهید.
                    </p>
                  </div>
                </div>
                <div className="mt-4 max-h-64 space-y-2 overflow-y-auto">
                  {overlapConflicts.map((conflict) => (
                    <div key={conflict.id} className="rounded-xl border border-[#E8EDE8] bg-[#F8FAF8] px-4 py-3">
                      <p className="text-sm font-bold text-[#1A3637]">{conflict.subject}</p>
                      <p className="mt-1 text-xs text-[#68756D]">
                        {conflict.start_time.slice(0, 5)} تا {conflict.end_time.slice(0, 5)}
                      </p>
                    </div>
                  ))}
                </div>
                <footer className="mt-5 flex flex-wrap justify-end gap-2 border-t border-[#E6ECE7] pt-4">
                  <button type="button" disabled={busy} onClick={() => { setPendingDraft(null); setOverlapConflicts([]); }} className="min-h-11 rounded-xl border border-[#DCE5DE] bg-white px-5 text-sm font-bold text-[#52675A] transition hover:bg-[#F6F8F6] disabled:opacity-50">
                    انصراف
                  </button>
                  <button type="button" disabled={busy} onClick={() => void persistMeeting(pendingDraft, true)} className="min-h-11 rounded-xl bg-[#187A4F] px-5 text-sm font-bold text-white transition hover:bg-[#126641] disabled:cursor-wait disabled:opacity-60">
                    {busy ? "در حال ثبت…" : "تأیید و ثبت جلسه"}
                  </button>
                </footer>
              </section>
            </div>
          )}
        </form>
      </div>
    </main>
  );
}
