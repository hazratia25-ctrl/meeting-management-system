"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { deleteMeetingWithAttachments } from "@/lib/meeting-deletion";
import JalaliDatePicker from "@/components/jalali-date-picker";
import { TimePicker } from "@/components/ui/time-picker";
import { MoreHorizontal, Pencil, Trash2, X, LoaderCircle } from "lucide-react";

type Meeting = {
  id: string; subject: string; meeting_date: string; start_time: string; end_time: string;
  location: string | null; description: string | null; status: string; is_public: boolean;
};
type Props = { meeting: Meeting; onUpdated: () => void; onDeleted: (id: string) => void };

export default function MeetingRowActions({ meeting, onUpdated, onDeleted }: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [subject, setSubject] = useState(meeting.subject);
  const [date, setDate] = useState(meeting.meeting_date);
  const [startTime, setStartTime] = useState(meeting.start_time.slice(0,5));
  const [endTime, setEndTime] = useState(meeting.end_time.slice(0,5));
  const [location, setLocation] = useState(meeting.location ?? "");
  const [description, setDescription] = useState(meeting.description ?? "");
  const [isPublic, setIsPublic] = useState(meeting.is_public);
  const [guests, setGuests] = useState<string[]>([]);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setMenuOpen(false); };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, [menuOpen]);

  async function openEditor() {
    setMenuOpen(false);
    setError("");
    setSubject(meeting.subject);
    setDate(meeting.meeting_date);
    setStartTime(meeting.start_time.slice(0,5));
    setEndTime(meeting.end_time.slice(0,5));
    setLocation(meeting.location ?? "");
    setDescription(meeting.description ?? "");
    setIsPublic(meeting.is_public);
    const supabase = createClient();
    const { data, error: guestError } = await supabase.from("meeting_guests").select("guest_name").eq("meeting_id", meeting.id).order("created_at");
    if (guestError) { setError("دریافت فهرست مهمانان ممکن نشد."); return; }
    setGuests((data ?? []).map((item) => item.guest_name));
    setEditOpen(true);
  }

  async function save() {
    if (!subject.trim() || !date || !startTime || !endTime || endTime <= startTime) {
      setError("موضوع، تاریخ و ساعت معتبر شروع و پایان را وارد کنید.");
      return;
    }
    setBusy(true); setError("");
    const supabase = createClient();
    const { error: updateError } = await supabase.rpc("update_meeting_details", {
      p_meeting_id: meeting.id, p_meeting_date: date, p_start_time: startTime,
      p_end_time: endTime, p_subject: subject.trim(), p_description: description.trim(),
      p_location: location.trim(), p_guest_names: guests.map((name) => name.trim()).filter(Boolean),
    });
    if (updateError) { setError(updateError.message || "ذخیره تغییرات انجام نشد."); setBusy(false); return; }
    const { error: visibilityError } = await supabase.rpc("update_meeting_visibility", {
      p_meeting_id: meeting.id, p_is_public: isPublic,
    });
    if (visibilityError) { setError("جزئیات جلسه ذخیره شد، اما تغییر انتشار عمومی انجام نشد: " + visibilityError.message); setBusy(false); onUpdated(); return; }
    setBusy(false); setEditOpen(false); onUpdated();
  }

  async function remove() {
    setBusy(true); setError("");
    const result = await deleteMeetingWithAttachments(meeting.id);
    if (result.error) { setError(result.error); setBusy(false); return; }
    setBusy(false); setDeleteOpen(false); onDeleted(meeting.id);
  }

  const field = "mt-1 min-h-11 w-full rounded-xl border border-[#DCE5DE] bg-white px-3 py-2 text-sm text-[#1A3637] outline-none focus:border-[#187A4F] focus:ring-2 focus:ring-[#187A4F]/15";
  return (
    <div ref={root} className={`relative inline-flex h-9 ${menuOpen ? "w-[70px]" : "w-9"} shrink-0 items-center justify-center transition-[width] duration-200 ease-out`} dir="rtl">
      {!menuOpen ? (
        <button type="button" aria-label="نمایش عملیات جلسه" aria-haspopup="menu" aria-expanded={false}
          onClick={() => setMenuOpen(true)}
          className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[#DCE5DE] bg-white text-[#52675A] transition-colors duration-150 hover:bg-[#F2F7F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]">
          <MoreHorizontal size={19} />
        </button>
      ) : (
        <div role="menu" aria-label="عملیات جلسه" onKeyDown={(event) => { if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return; event.preventDefault(); const items = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')); const index = items.indexOf(document.activeElement as HTMLButtonElement); const delta = event.key === "ArrowDown" ? 1 : -1; items[(index + delta + items.length) % items.length]?.focus(); }} className="meeting-actions-swap flex h-9 w-[70px] items-center justify-center gap-0 rounded-lg border border-[#E0E9E2] bg-white p-0.5 shadow-sm">
          <button role="menuitem" type="button" aria-label="ویرایش جلسه" title="ویرایش" onClick={openEditor} className="flex h-7 w-7 items-center justify-center rounded-md text-[#1A3637] transition-colors hover:bg-[#F2F7F3] focus:bg-[#F2F7F3] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]">
            <Pencil size={15}/>
          </button>
          <button role="menuitem" type="button" aria-label="حذف جلسه" title="حذف" onClick={() => { setMenuOpen(false); setError(""); setDeleteOpen(true); }} className="flex h-7 w-7 items-center justify-center rounded-md text-[#C34D32] transition-colors hover:bg-[#FFF0EA] focus:bg-[#FFF0EA] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C34D32]">
            <Trash2 size={15}/>
          </button>
        </div>
      )}

      {editOpen && <div className="fixed inset-0 z-[120] flex items-center justify-center overflow-y-auto bg-[#102728]/55 p-3 backdrop-blur-[2px]" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) setEditOpen(false); }}>
        <section role="dialog" aria-modal="true" aria-labelledby={`edit-meeting-${meeting.id}`} className="my-auto max-h-[94vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-[#DCE7DE] bg-[#F9FBF9] p-4 shadow-2xl sm:p-6">
          <header className="mb-4 flex items-center justify-between gap-3">
            <div><h2 id={`edit-meeting-${meeting.id}`} className="text-base font-black text-[#1A3637]">ویرایش اطلاعات جلسه</h2><p className="mt-1 text-xs text-[#718078]">اطلاعات و مهمانان جلسه را اصلاح کنید.</p></div>
            <button type="button" disabled={busy} onClick={() => setEditOpen(false)} aria-label="بستن پنجره" className="flex h-9 w-9 items-center justify-center rounded-lg text-[#68756D] hover:bg-white"><X size={18}/></button>
          </header>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-xs font-bold text-[#344C3D] sm:col-span-2">موضوع جلسه<input className={field} maxLength={300} value={subject} onChange={(e) => setSubject(e.target.value)}/></label>
            <label className="text-xs font-bold text-[#344C3D]">مکان برگزاری<input className={field} maxLength={300} value={location} onChange={(e) => setLocation(e.target.value)} placeholder="مکان جلسه"/></label>
            <label className="text-xs font-bold text-[#344C3D]">ساعت شروع<TimePicker value={startTime} onChange={(v) => setStartTime(v ?? "")} step={5} className="mt-1 w-full"/></label>
            <label className="text-xs font-bold text-[#344C3D]">ساعت پایان<TimePicker value={endTime} min={startTime} onChange={(v) => setEndTime(v ?? "")} step={5} className="mt-1 w-full"/></label>
            <div className="rounded-xl border border-[#E3EBE4] bg-white p-3 sm:col-span-2"><JalaliDatePicker value={date} onChange={setDate} required/></div>
            <label className="text-xs font-bold text-[#344C3D] sm:col-span-2">توضیحات<textarea className={field + " min-h-24 resize-y"} rows={3} value={description} onChange={(e) => setDescription(e.target.value)} /></label>
            <div className="sm:col-span-2 rounded-xl border border-[#E3EBE4] bg-white p-3">
              <div className="mb-2 flex items-center justify-between gap-2"><span className="text-xs font-bold text-[#344C3D]">مهمانان جلسه</span><button type="button" onClick={() => setGuests((items) => [...items, ""])} className="min-h-9 rounded-lg bg-[#EAF3ED] px-3 text-xs font-bold text-[#187A4F]">افزودن مهمان</button></div>
              {guests.map((guest, index) => <div key={index} className="mb-2 flex gap-2"><input className={field + " mt-0"} value={guest} onChange={(e) => setGuests((items) => items.map((item, i) => i === index ? e.target.value : item))} placeholder={`نام مهمان ${index + 1}`}/><button type="button" aria-label="حذف مهمان" onClick={() => setGuests((items) => items.filter((_, i) => i !== index))} className="min-h-11 rounded-lg px-3 text-xs font-bold text-[#C34D32] hover:bg-[#FFF0EA]">حذف</button></div>)}
            </div>
            <label className="flex min-h-11 items-center gap-2 text-xs font-bold text-[#344C3D] sm:col-span-2"><input type="checkbox" checked={isPublic} onChange={(e) => setIsPublic(e.target.checked)} className="h-4 w-4 accent-[#187A4F]"/> انتشار عمومی جلسه</label>
          </div>
          {error && <p role="alert" className="mt-3 rounded-lg bg-[#FFF0EA] p-3 text-xs leading-6 text-[#B94E39]">{error}</p>}
          <footer className="mt-5 flex flex-wrap justify-end gap-2 border-t border-[#E3EBE4] pt-4">
            <button type="button" disabled={busy} onClick={() => setEditOpen(false)} className="min-h-11 rounded-xl border border-[#DCE5DE] bg-white px-4 text-xs font-bold text-[#52675A]">انصراف</button>
            <button type="button" disabled={busy} onClick={() => void save()} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#187A4F] px-5 text-xs font-bold text-white disabled:opacity-60">{busy && <LoaderCircle size={15} className="animate-spin"/>}ذخیره تغییرات</button>
          </footer>
        </section>
      </div>}

      {deleteOpen && <div className="fixed inset-0 z-[120] flex items-center justify-center bg-[#102728]/55 p-4 backdrop-blur-[2px]" onMouseDown={(e) => { if (e.target === e.currentTarget && !busy) setDeleteOpen(false); }}>
        <section role="alertdialog" aria-modal="true" aria-labelledby={`delete-meeting-${meeting.id}`} className="w-full max-w-md rounded-2xl border border-[#E0E9E2] bg-white p-5 shadow-2xl">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FFF0EA] text-[#C34D32]"><Trash2 size={20}/></div>
          <h2 id={`delete-meeting-${meeting.id}`} className="mt-3 text-base font-black text-[#1A3637]">حذف جلسه</h2>
          <p className="mt-2 text-sm leading-7 text-[#68756D]">آیا از حذف جلسه «{meeting.subject}» اطمینان دارید؟ اطلاعات وابسته و پیوست‌های آن نیز طبق دسترسی‌های سامانه حذف خواهند شد. این عملیات قابل بازگشت نیست.</p>
          {error && <p role="alert" className="mt-3 rounded-lg bg-[#FFF0EA] p-3 text-xs leading-6 text-[#B94E39]">{error}</p>}
          <footer className="mt-5 flex justify-end gap-2"><button type="button" disabled={busy} onClick={() => setDeleteOpen(false)} className="min-h-10 rounded-lg border border-[#DCE5DE] px-4 text-xs font-bold text-[#52675A]">انصراف</button><button type="button" disabled={busy} onClick={() => void remove()} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-[#C34D32] px-4 text-xs font-bold text-white disabled:opacity-60">{busy && <LoaderCircle size={14} className="animate-spin"/>}حذف قطعی</button></footer>
        </section>
      </div>}
    </div>
  );
}
