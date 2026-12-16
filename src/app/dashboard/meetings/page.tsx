"use client";

import { useAlertMessages } from "@/components/system-alerts";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import JalaliDatePicker from "@/components/jalali-date-picker";
import { TimePicker } from "@/components/ui/time-picker";

export default function NewMeetingPage() {
  const router = useRouter();
  const [subject,setSubject]=useState("");
  const [location,setLocation]=useState("");
  const [date,setDate]=useState("");
  const [time,setTime]=useState("");
  const [endTime,setEndTime]=useState("");
  const [description,setDescription]=useState("");
  const [publishPublicly,setPublishPublicly]=useState(true);
  const [guests,setGuests]=useState<string[]>([""]);
  const [busy,setBusy]=useState(false);
  const { setError, setMessage } = useAlertMessages();

  function changeGuest(index:number,value:string){setGuests(current=>current.map((guest,i)=>i===index?value:guest));}
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();if(!date){setError("لطفاً تاریخ جلسه را از تقویم شمسی انتخاب کنید.");return;}if(!time){setError("لطفاً ساعت شروع جلسه را انتخاب کنید.");return;}if(!endTime){setError("لطفاً ساعت پایان جلسه را انتخاب کنید.");return;}if(endTime<=time){setError("ساعت پایان باید بعد از ساعت شروع باشد.");return;}setBusy(true);setError("");
    const supabase=createClient();
    const {data:{user}}=await supabase.auth.getUser();
    if(!user){router.replace("/login");return;}
    const {data:meeting,error:meetingError}=await supabase.from("meetings").insert({
      meeting_date:date,start_time:time,end_time:endTime,subject:subject.trim(),location:location.trim()||null,description:description.trim()||null,created_by:user.id,status:"pending_approval",is_public:publishPublicly
    }).select("id,status").single();
    if(meetingError||!meeting){setError(meetingError?.message||"ثبت جلسه انجام نشد.");setBusy(false);return;}
    const guestRows=guests.map(name=>name.trim()).filter(Boolean).map(guest_name=>({meeting_id:meeting.id,guest_name}));
    if(guestRows.length){const {error:guestError}=await supabase.from("meeting_guests").insert(guestRows);if(guestError){setError("جلسه ثبت شد، اما ثبت مهمانان با خطا مواجه شد. شناسه جلسه: "+meeting.id);setBusy(false);return;}}
    setError("");setMessage(meeting.status === "scheduled" ? "جلسه با موفقیت ثبت، تأیید و برنامه‌ریزی شد." : publishPublicly ? "درخواست جلسه ثبت شد؛ پس از تأیید، موضوع و زمان آن در تقویم عمومی نمایش داده می‌شود." : "درخواست جلسه با موفقیت ثبت شد.");router.replace("/dashboard");router.refresh();
  }
  return <main className="min-h-screen px-5 py-8 sm:px-8"><div className="mx-auto max-w-5xl"><button onClick={()=>router.push("/dashboard")} className="text-sm font-bold text-[#17794F]">← بازگشت به داشبورد</button><h1 className="mt-5 text-2xl font-black">ثبت درخواست جلسه</h1><p className="mt-2 text-sm leading-7 text-[#818169]">جلسه ثبت‌شده توسط مدیرکل یا کارشناس مسئول به‌صورت خودکار تأیید و برنامه‌ریزی می‌شود؛ درخواست سایر کاربران برای بررسی ارسال خواهد شد.</p><form onSubmit={submit} className="mt-7 space-y-6 rounded-3xl border border-[#DCE8DF] bg-white p-4 shadow-sm sm:p-7 lg:p-8">
  <label className="block text-sm font-bold">موضوع جلسه<input required maxLength={300} value={subject} onChange={e=>setSubject(e.target.value)} className="mt-2 w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 font-normal" /></label>
  <label className="block text-sm font-bold">مکان برگزاری<input maxLength={300} value={location} onChange={e=>setLocation(e.target.value)} placeholder="برای مثال: سالن جلسات معاونت" className="mt-2 w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 font-normal" /></label>
  <section className="space-y-4 rounded-2xl border border-[#E1EAE4] bg-[#FCFEFC] p-3 sm:p-5"><div className="text-sm font-bold text-[#1A3537]">تاریخ برگزاری<div className="mt-3"><JalaliDatePicker value={date} onChange={setDate} required /></div></div><div className="grid gap-4 border-t border-[#E5ECE6] pt-4 sm:grid-cols-2"><div className="text-sm font-bold text-[#1A3537]">ساعت شروع<div className="mt-2"><TimePicker value={time || null} onChange={(value) => setTime(value || "")} step={5} /></div></div><div className="text-sm font-bold text-[#1A3537]">ساعت پایان<div className="mt-2"><TimePicker value={endTime || null} min={time || undefined} onChange={(value) => setEndTime(value || "")} step={5} /></div></div></div></section>
  <label className="flex items-start gap-3 rounded-2xl border border-[#DCE8DF] bg-[#F2F7F3] px-4 py-4"><input type="checkbox" checked={publishPublicly} onChange={e=>setPublishPublicly(e.target.checked)} className="mt-1 h-4 w-4 accent-[#17794F]" /><span><span className="block text-sm font-bold text-[#1A3537]">انتشار عمومی در تقویم صفحه اصلی</span><span className="mt-1 block text-xs font-normal leading-6 text-[#68756D]">با فعال‌کردن این گزینه، موضوع، تاریخ، ساعت و وضعیت جلسه پس از تأیید نهایی در تقویم عمومی نمایش داده می‌شود. مهمانان و توضیحات جلسه منتشر نمی‌شوند.</span></span></label>
  <label className="block text-sm font-bold">توضیحات<textarea rows={4} value={description} onChange={e=>setDescription(e.target.value)} className="mt-2 w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 font-normal" /></label>
  <div><div className="flex items-center justify-between"><h2 className="text-sm font-bold">مهمانان جلسه</h2><button type="button" onClick={()=>setGuests(current=>[...current,""])} className="text-sm font-bold text-[#17794F]">افزودن مهمان +</button></div><div className="mt-3 space-y-3">{guests.map((guest,index)=><div key={index} className="flex gap-2"><input value={guest} onChange={e=>changeGuest(index,e.target.value)} placeholder={`نام مهمان ${index+1}`} className="min-w-0 flex-1 rounded-xl border border-[#1A3537]/15 px-4 py-3 text-sm" />{guests.length>1&&<button type="button" onClick={()=>setGuests(current=>current.filter((_,i)=>i!==index))} className="rounded-xl border border-[#F36241]/30 px-3 text-sm text-[#C34D32]">حذف</button>}</div>)}</div></div>
  
  <button disabled={busy} className="w-full rounded-xl bg-[#17794F] px-5 py-4 text-sm font-bold text-white disabled:opacity-50">{busy?"در حال ثبت…":"ثبت و ارسال درخواست جلسه"}</button>
</form></div></main>;
}
