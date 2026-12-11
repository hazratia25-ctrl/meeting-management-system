"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import JalaliDatePicker from "@/components/jalali-date-picker";
import { TimePicker } from "@/components/ui/time-picker";
import { EmptyState } from "@/components/ui/empty-state";
import { SkeletonRow } from "@/components/ui/skeleton";

type Schedule = { id: string; schedule_date: string; program_name: string; program_time: string; status: string; is_published: boolean };
type Expert = { id: string; full_name: string; avatar_path: string | null; phone: string | null; internal_extension: string | null; eitaa_id: string | null; public_contact_approved: boolean };
type PublicContact = { id: string; user_id: string; is_published: boolean };

export default function PublicInfoAdmin() {
  const router = useRouter();
  const [rows, setRows] = useState<Schedule[]>([]);
  const [experts, setExperts] = useState<Expert[]>([]);
  const [publishedContacts, setPublishedContacts] = useState<PublicContact[]>([]);
  const [date, setDate] = useState("");
  const [name, setName] = useState("");
  const [time, setTime] = useState("");
  const [status, setStatus] = useState("برنامه‌ریزی‌شده");
  const [busy, setBusy] = useState(false);
  const [busyRow, setBusyRow] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    const { data: roles, error: roleCheckError } = await supabase.from("user_roles").select("role").eq("user_id", user.id).eq("is_active", true);
    if (roleCheckError) { setError("بررسی سطح دسترسی انجام نشد."); setLoading(false); return; }
    if (!roles?.some((role) => role.role === "director_general")) {
      setError("مدیریت اطلاعات عمومی فقط در اختیار مدیرکل است.");
      setLoading(false);
      return;
    }
    const [{ data: scheduleData, error: scheduleError }, { data: roleRows, error: roleError }, { data: contacts, error: contactsError }] = await Promise.all([
      supabase.from("public_schedules").select("id,schedule_date,program_name,program_time,status,is_published").order("schedule_date", { ascending: false }),
      supabase.from("user_roles").select("user_id").eq("role", "followup_expert").eq("is_active", true),
      supabase.from("public_contacts").select("id,user_id,is_published"),
    ]);
    if (scheduleError || roleError || contactsError) {
      setError("دریافت اطلاعات عمومی ممکن نشد؛ دسترسی‌ها و ارتباط پایگاه داده را بررسی کنید.");
      setLoading(false);
      return;
    }
    const ids = (roleRows || []).map((row) => row.user_id);
    const { data: profiles, error: profilesError } = ids.length
      ? await supabase.from("profiles").select("id,full_name,avatar_path,phone,internal_extension,eitaa_id,public_contact_approved").in("id", ids).eq("is_active", true).order("full_name")
      : { data: [], error: null };
    if (profilesError) { setError("دریافت پروفایل کارشناسان پیگیری ممکن نشد."); setLoading(false); return; }
    setRows((scheduleData || []) as Schedule[]);
    setExperts((profiles || []) as Expert[]);
    setPublishedContacts((contacts || []) as PublicContact[]);
    setLoading(false);
  }, [router]);

  useEffect(() => { void load(); }, [load]);

  async function addSchedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!name.trim()) { setError("نام برنامه را وارد کنید."); return; }
    if (!date) { setError("لطفاً تاریخ برنامه را در تقویم شمسی انتخاب کنید."); return; }
    if (!time) { setError("لطفاً ساعت برنامه را انتخاب کنید."); return; }
    setBusy(true); setError(""); setMessage("");
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/login"); setBusy(false); return; }
    const { error: insertError } = await supabase.from("public_schedules").insert({
      schedule_date: date, program_name: name.trim(), program_time: time, status, is_published: true, created_by: user.id,
    });
    if (insertError) setError("ثبت برنامه انجام نشد: " + insertError.message);
    else { setName(""); setDate(""); setTime(""); setMessage("برنامه در تقویم عمومی ثبت شد."); await load(); }
    setBusy(false);
  }

  async function toggleSchedule(row: Schedule) {
    setBusyRow(row.id); setError(""); setMessage("");
    const { error: updateError } = await createClient().from("public_schedules").update({ is_published: !row.is_published }).eq("id", row.id);
    if (updateError) setError("تغییر وضعیت انتشار برنامه انجام نشد: " + updateError.message);
    else {
      setRows((current) => current.map((item) => item.id === row.id ? { ...item, is_published: !row.is_published } : item));
      setMessage(row.is_published ? "انتشار برنامه متوقف شد." : "برنامه در صفحه عمومی منتشر شد.");
    }
    setBusyRow(null);
  }
  async function removeSchedule(id: string) {
    if (!window.confirm("این برنامه از فهرست برنامه‌های عمومی حذف شود؟")) return;
    setBusyRow(id); setError(""); setMessage("");
    const { error: deleteError } = await createClient().from("public_schedules").delete().eq("id", id);
    if (deleteError) setError("حذف برنامه انجام نشد: " + deleteError.message);
    else { setRows((current) => current.filter((item) => item.id !== id)); setMessage("برنامه حذف شد."); }
    setBusyRow(null);
  }

  async function toggleContact(expert: Expert) {
    setBusyRow(expert.id); setError(""); setMessage("");
    if (!expert.public_contact_approved) {
      setError("این کارشناس هنوز رضایت انتشار عمومی را ثبت نکرده است؛ امکان انتشار اطلاعات او وجود ندارد.");
      setBusyRow(null);
      return;
    }
    const existing = publishedContacts.find((contact) => contact.user_id === expert.id);
    const nextPublished = !existing?.is_published;
    const payload = {
      user_id: expert.id,
      display_name: expert.full_name,
      avatar_path: expert.avatar_path,
      phone: expert.phone,
      internal_extension: expert.internal_extension,
      eitaa_id: expert.eitaa_id,
      is_published: nextPublished,
    };
    const { error: saveError } = await createClient().from("public_contacts").upsert(payload, { onConflict: "user_id" });
    if (saveError) setError("ذخیره وضعیت انتشار اطلاعات تماس انجام نشد: " + saveError.message);
    else { setMessage(nextPublished ? "اطلاعات تماس کارشناس در صفحه عمومی منتشر شد." : "انتشار اطلاعات تماس کارشناس متوقف شد."); await load(); }
    setBusyRow(null);
  }

  return (
    <main className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-5xl">
        <button onClick={() => router.push("/dashboard")} className="text-sm font-bold text-[#17794F]">← داشبورد</button>
        <h1 className="mt-5 text-2xl font-black">مدیریت اطلاعات عمومی</h1>
        <p className="mt-2 text-sm text-[#818169]">مدیریت برنامه کاری مدیرکل و انتشار اطلاعات تماس کارشناسان پیگیری با رضایت آنان.</p>
        {error && <p role="alert" className="mt-4 rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</p>}
        {message && <p role="status" className="mt-4 rounded-xl bg-[#EEEFE3] p-4 text-sm text-[#17794F]">{message}</p>}

        <section className="mt-8">
          <h2 className="text-lg font-black">برنامه کاری مدیرکل</h2>
          <form onSubmit={addSchedule} className="mt-4 grid gap-4 rounded-2xl border bg-white p-6 sm:grid-cols-2">
            <label className="text-sm font-bold">نام برنامه<input required maxLength={160} value={name} onChange={(event) => setName(event.target.value)} className="mt-2 w-full rounded-xl border px-3 py-3 font-normal" /></label>
            <div className="text-sm font-bold sm:col-span-2">تاریخ برنامه <div className="mt-2 max-w-xl"><JalaliDatePicker value={date} onChange={setDate} /></div></div>
            <div className="text-sm font-bold">ساعت برنامه<div className="mt-2"><TimePicker value={time || null} onChange={(value) => setTime(value || "")} step={5}/></div></div>
            <label className="text-sm font-bold">وضعیت<input required maxLength={80} value={status} onChange={(event) => setStatus(event.target.value)} className="mt-2 w-full rounded-xl border px-3 py-3 font-normal" /></label>
            <button disabled={busy} className="rounded-xl bg-[#17794F] px-5 py-3 text-sm font-bold text-white disabled:opacity-50 sm:col-span-2">{busy ? "در حال ثبت…" : "افزودن به تقویم عمومی"}</button>
          </form>
          <div className="mt-4 space-y-3">
            {loading ? <div className="space-y-3"><SkeletonRow shimmer /><SkeletonRow shimmer /></div> : rows.length === 0 ? <EmptyState title="برنامه‌ای ثبت نشده است" description="برای نمایش برنامه در تقویم عمومی، فرم بالا را تکمیل کنید." /> : rows.map((row) => <article key={row.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-white p-4">
              <div><h3 className="font-bold">{row.program_name}</h3><p className="mt-1 text-xs text-[#818169]">{new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "long", timeZone: "UTC" }).format(new Date(row.schedule_date + "T12:00:00Z"))} · {row.program_time.slice(0, 5)} · {row.status}</p></div>
              <div className="flex gap-2"><button disabled={busyRow === row.id} onClick={() => void toggleSchedule(row)} className="rounded-lg border px-3 py-2 text-xs font-bold disabled:opacity-50">{row.is_published ? "عدم انتشار" : "انتشار"}</button><button disabled={busyRow === row.id} onClick={() => void removeSchedule(row.id)} className="rounded-lg border border-[#F36241]/30 px-3 py-2 text-xs text-[#C34D32] disabled:opacity-50">حذف</button></div>
            </article>)}
          </div>
        </section>

        <section className="mt-12">
          <h2 className="text-lg font-black">اطلاعات تماس کارشناسان پیگیری</h2>
          <p className="mt-2 text-sm leading-7 text-[#818169]">فقط کارشناسانی که در پروفایل خود رضایت انتشار را فعال کرده‌اند قابل انتشار هستند. لغو رضایت توسط کارشناس، انتشار را خودکار متوقف می‌کند.</p>
          <div className="mt-4 space-y-3">
            {loading ? <div className="space-y-3"><SkeletonRow shimmer /><SkeletonRow shimmer /></div> : experts.map((expert) => {
              const contact = publishedContacts.find((item) => item.user_id === expert.id);
              const published = Boolean(contact?.is_published);
              return <article key={expert.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border bg-white p-4">
                <div>
                  <h3 className="font-bold">{expert.full_name}</h3>
                  <p className="mt-1 text-xs text-[#818169]">{expert.phone ? `تلفن: ${expert.phone}` : "بدون تلفن"}{expert.internal_extension ? ` · داخلی: ${expert.internal_extension}` : ""}{expert.eitaa_id ? ` · ایتا: ${expert.eitaa_id}` : ""}</p>
                  <p className={`mt-2 text-xs font-bold ${expert.public_contact_approved ? "text-[#17794F]" : "text-[#C34D32]"}`}>{expert.public_contact_approved ? "رضایت انتشار ثبت شده" : "رضایت انتشار ثبت نشده"}</p>
                </div>
                <button disabled={!expert.public_contact_approved || busyRow === expert.id} onClick={() => void toggleContact(expert)} className="rounded-xl bg-[#17794F] px-4 py-2.5 text-xs font-bold text-white disabled:cursor-not-allowed disabled:bg-[#818169]">{published ? "توقف انتشار" : "انتشار اطلاعات تماس"}</button>
              </article>;
            })}
            {!loading && experts.length === 0 && <EmptyState title="کارشناس پیگیری فعالی وجود ندارد" description="کارشناسان فعال پس از ثبت اطلاعات پروفایل در این فهرست ظاهر می‌شوند." />}
          </div>
        </section>
      </div>
    </main>
  );
}
