"use client";

import { useAlertMessages } from "@/components/system-alerts";

import {useEffect,useState} from "react";
import {useParams,useRouter} from "next/navigation";
import {createClient} from "@/lib/supabase/client";
import JalaliDatePicker from "@/components/jalali-date-picker";
import { TimePicker } from "@/components/ui/time-picker";

type Meeting={id:string;meeting_date:string;start_time:string;subject:string;description:string|null;status:string;created_by:string;created_at:string};
type Guest={id:string;guest_name:string};
type Action={id:string;title:string;description:string;due_at:string|null;priority:string;status:string};
const statusLabels:Record<string,string>={pending_approval:"در انتظار تأیید",returned_for_revision:"برگشت برای اصلاح",scheduled:"برنامه‌ریزی‌شده",in_progress:"در حال برگزاری",completed:"برگزارشده",cancelled:"لغوشده",postponed:"به تعویق افتاده",rejected:"ردشده"};
const priorityLabels:Record<string,string>={urgent:"فوری",high:"بالا",normal:"عادی",low:"پایین"};
const actionLabels:Record<string,string>={assigned:"ارجاع‌شده",in_progress:"در حال انجام",returned:"برگشت برای اصلاح",submitted_for_review:"در انتظار بررسی نهایی",completed:"تکمیل‌شده"};
export default function MeetingDetailsPage(){
 const params=useParams<{id:string}>();const router=useRouter();
 const [meeting,setMeeting]=useState<Meeting|null>(null);const [guests,setGuests]=useState<Guest[]>([]);const [actions,setActions]=useState<Action[]>([]);
 const [loading,setLoading]=useState(true);const {setError,setMessage:setNotice}=useAlertMessages();const [canManage,setCanManage]=useState(false);const [operation,setOperation]=useState<"cancel"|"postpone">("postpone");const [newDate,setNewDate]=useState("");const [newTime,setNewTime]=useState("");const [reason,setReason]=useState("");const [busy,setBusy]=useState(false);const [editing,setEditing]=useState(false);const [editSubject,setEditSubject]=useState("");const [editDate,setEditDate]=useState("");const [editTime,setEditTime]=useState("");const [editDescription,setEditDescription]=useState("");const [editGuests,setEditGuests]=useState<string[]>([]);
 useEffect(()=>{
  let alive=true;
  const supabase=createClient();
  const refresh=async()=>{
   const {data:m,error:me}=await supabase.from("meetings").select("id,meeting_date,start_time,subject,description,status,created_by,created_at").eq("id",params.id).maybeSingle();
   if(!alive)return;
   if(me||!m){setError("جلسه یافت نشد یا دسترسی مشاهده آن برای حساب شما مجاز نیست.");setLoading(false);return;}
   setMeeting(m as Meeting);
   const [g,a]=await Promise.all([
    supabase.from("meeting_guests").select("id,guest_name").eq("meeting_id",params.id),
    supabase.from("actions").select("id,title,description,due_at,priority,status").eq("meeting_id",params.id).order("due_at",{ascending:true,nullsFirst:false})
   ]);
   if(!alive)return;
   if(!g.error)setGuests((g.data||[]) as Guest[]);
   if(!a.error)setActions((a.data||[]) as Action[]);
   setLoading(false);
  };
  const channel=supabase.channel("meeting-detail:"+params.id)
   .on("postgres_changes",{event:"*",schema:"public",table:"meetings",filter:"id=eq."+params.id},()=>void refresh())
   .on("postgres_changes",{event:"*",schema:"public",table:"meeting_guests",filter:"meeting_id=eq."+params.id},()=>void refresh())
   .on("postgres_changes",{event:"*",schema:"public",table:"actions",filter:"meeting_id=eq."+params.id},()=>void refresh())
   .on("postgres_changes",{event:"*",schema:"public",table:"meeting_status_history",filter:"meeting_id=eq."+params.id},()=>void refresh())
   .subscribe();
  (async()=>{
   const {data:{user}}=await supabase.auth.getUser();
   if(!user){router.replace("/login");return;}
   const {data:roles}=await supabase.from("user_roles").select("role").eq("user_id",user.id).eq("is_active",true);
   if(roles?.some(r=>["director_general","responsible_expert"].includes(r.role)))setCanManage(true);
   await refresh();
  })();
  return()=>{alive=false;void supabase.removeChannel(channel)};
 },[params.id,router,setError]);
 function startEditing(){if(!meeting)return;setEditSubject(meeting.subject);setEditDate(meeting.meeting_date);setEditTime(meeting.start_time.slice(0,5));setEditDescription(meeting.description||"");setEditGuests(guests.map(g=>g.guest_name));setEditing(true);setError("");setNotice("");}
 async function saveMeetingDetails(){if(!meeting)return;if(!editDate||!editTime||!editSubject.trim()){setError("تاریخ، ساعت و موضوع جلسه الزامی است.");return;}setBusy(true);setError("");setNotice("");const {error:e}=await createClient().rpc("update_meeting_details",{p_meeting_id:meeting.id,p_meeting_date:editDate,p_start_time:editTime,p_subject:editSubject.trim(),p_description:editDescription.trim()||null,p_guest_names:editGuests.map(x=>x.trim()).filter(Boolean)});if(e){setError(e.message||"ویرایش جزئیات جلسه انجام نشد.");setBusy(false);return;}const supabase=createClient();const [{data:m},{data:g}]=await Promise.all([supabase.from("meetings").select("id,meeting_date,start_time,subject,description,status,created_by,created_at").eq("id",meeting.id).maybeSingle(),supabase.from("meeting_guests").select("id,guest_name").eq("meeting_id",meeting.id)]);if(m)setMeeting(m as Meeting);setGuests((g||[]) as Guest[]);setEditing(false);setNotice("جزئیات جلسه و فهرست مهمانان به‌روزرسانی شد؛ سوابق تغییر و اعلان‌های مرتبط ثبت شدند.");setBusy(false);}
 async function submitMeetingOperation(){if(!meeting)return;if(!reason.trim()){setError("ثبت دلیل عملیات الزامی است.");return;}if(operation==="postpone"&&(!newDate||!newTime)){setError("تاریخ و ساعت جدید را وارد کنید.");return;}setBusy(true);setError("");setNotice("");const {error:e}=await createClient().rpc("manage_meeting_schedule",{p_meeting_id:meeting.id,p_operation:operation,p_new_date:operation==="postpone"?newDate:null,p_new_time:operation==="postpone"?newTime:null,p_reason:reason.trim()});if(e)setError(e.message);else{setNotice(operation==="cancel"?"جلسه لغو شد و اعلان برای کاربران مرتبط ثبت شد.":"زمان جلسه تغییر کرد و اعلان برای کاربران مرتبط ثبت شد.");setReason("");const {data:m}=await createClient().from("meetings").select("id,meeting_date,start_time,subject,description,status,created_by,created_at").eq("id",meeting.id).maybeSingle();if(m)setMeeting(m as Meeting);}setBusy(false)}
 const dateLabel=(value:string)=>new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"full",timeZone:"UTC"}).format(new Date(value+"T12:00:00Z"));
 return <main className="min-h-screen px-5 py-8 sm:px-8"><div className="mx-auto max-w-5xl">
  <button onClick={()=>router.push("/dashboard/meetings/list")} className="text-sm font-bold text-[#17794F]">← بازگشت به فهرست جلسات</button>
  {loading?<p className="py-16 text-center text-sm text-[#818169]">در حال دریافت اطلاعات جلسه…</p>:meeting&&<>
   <header className="mt-6 rounded-3xl bg-[#1A3537] p-7 text-[#FFFAF0] sm:p-9"><div className="flex flex-wrap items-center justify-between gap-3"><span className="rounded-full bg-white/10 px-3 py-2 text-xs font-bold">{statusLabels[meeting.status]||meeting.status}</span><span className="text-xs text-white/65">شناسه: <b dir="ltr">{meeting.id.slice(0,8)}</b></span></div><h1 className="mt-5 text-2xl font-black leading-10 sm:text-3xl">{meeting.subject}</h1><p className="mt-3 text-sm text-white/75">{dateLabel(meeting.meeting_date)} · ساعت {meeting.start_time.slice(0,5)}</p></header>
   <section className="mt-6 rounded-2xl border border-[#1A3537]/10 bg-white p-6"><h2 className="font-black">توضیحات جلسه</h2><p className="mt-3 whitespace-pre-wrap text-sm leading-8 text-[#6B7280]">{meeting.description||"برای این جلسه توضیحی ثبت نشده است."}</p></section>
   {canManage&&["scheduled","in_progress","postponed"].includes(meeting.status)&&<section className="mt-6 rounded-2xl border border-[#17794F]/20 bg-white p-6"><div className="flex flex-wrap items-center justify-between gap-3"><div><h2 className="font-black">ویرایش جزئیات جلسه</h2><p className="mt-2 text-xs leading-6 text-[#818169]">پس از تأیید جلسه، مدیرکل و کارشناس مسئول می‌توانند اطلاعات اصلی و مهمانان را ویرایش کنند.</p></div>{!editing&&<button type="button" onClick={startEditing} className="rounded-xl bg-[#17794F] px-4 py-2.5 text-xs font-bold text-white">ویرایش اطلاعات</button>}</div>{editing&&<div className="mt-5 space-y-4"><label className="block text-sm font-bold">موضوع جلسه<input value={editSubject} onChange={e=>setEditSubject(e.target.value)} maxLength={300} className="mt-2 w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 font-normal"/></label><div className="grid gap-4 sm:grid-cols-2"><div className="text-sm font-bold">تاریخ جلسه<div className="mt-2"><JalaliDatePicker value={editDate} onChange={setEditDate} required/></div></div><div className="text-sm font-bold">ساعت شروع<div className="mt-2"><TimePicker value={editTime || null} onChange={(value) => setEditTime(value || "")} step={5}/></div></div></div><label className="block text-sm font-bold">توضیحات<textarea rows={3} value={editDescription} onChange={e=>setEditDescription(e.target.value)} className="mt-2 w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 font-normal"/></label><div><div className="flex items-center justify-between"><h3 className="text-sm font-bold">مهمانان جلسه</h3><button type="button" onClick={()=>setEditGuests(x=>[...x,""])} className="text-xs font-bold text-[#17794F]">افزودن مهمان +</button></div><div className="mt-3 space-y-2">{editGuests.map((guest,index)=><div key={index} className="flex gap-2"><input value={guest} onChange={e=>setEditGuests(x=>x.map((v,i)=>i===index?e.target.value:v))} maxLength={200} placeholder="نام مهمان" className="min-w-0 flex-1 rounded-xl border border-[#1A3537]/15 px-4 py-3 text-sm"/><button type="button" onClick={()=>setEditGuests(x=>x.filter((_,i)=>i!==index))} className="rounded-xl border border-[#F36241]/30 px-3 text-xs text-[#C34D32]">حذف</button></div>)}</div></div><div className="flex flex-wrap gap-3"><button type="button" disabled={busy} onClick={()=>void saveMeetingDetails()} className="rounded-xl bg-[#17794F] px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{busy?"در حال ثبت…":"ذخیره تغییرات"}</button><button type="button" disabled={busy} onClick={()=>setEditing(false)} className="rounded-xl border border-[#1A3537]/15 px-5 py-3 text-sm font-bold">انصراف</button></div></div>}</section>}

   {canManage&&["scheduled","in_progress","postponed"].includes(meeting.status)&&<section className="mt-6 rounded-2xl border border-[#F36241]/25 bg-white p-6"><h2 className="font-black text-[#1A3537]">مدیریت زمان یا لغو جلسه</h2><p className="mt-2 text-xs leading-6 text-[#818169]">این عملیات فقط برای مدیرکل و کارشناس مسئول فعال است. دلیل تغییر یا لغو باید ثبت شود.</p><div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={()=>setOperation("postpone")} className={`rounded-xl px-4 py-2 text-sm font-bold ${operation==="postpone"?"bg-[#17794F] text-white":"bg-[#EEEFE3] text-[#1A3537]"}`}>تغییر زمان / تعویق</button><button type="button" onClick={()=>setOperation("cancel")} className={`rounded-xl px-4 py-2 text-sm font-bold ${operation==="cancel"?"bg-[#F36241] text-white":"bg-[#EEEFE3] text-[#1A3537]"}`}>لغو جلسه</button></div>{operation==="postpone"&&<div className="mt-4 grid gap-3 sm:grid-cols-2"><div className="text-sm font-bold">تاریخ جدید<div className="mt-2"><JalaliDatePicker value={newDate} onChange={setNewDate} required /></div></div><div className="text-sm font-bold">ساعت جدید<div className="mt-2"><TimePicker value={newTime || null} onChange={(value) => setNewTime(value || "")} step={5}/></div></div></div>}<label className="mt-4 block text-sm font-bold">دلیل الزامی<textarea rows={3} value={reason} onChange={e=>setReason(e.target.value)} className="mt-2 w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 font-normal" placeholder="دلیل تغییر زمان یا لغو جلسه…"/></label><button type="button" disabled={busy} onClick={()=>void submitMeetingOperation()} className="mt-4 rounded-xl bg-[#1A3537] px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{busy?"در حال ثبت…":operation==="cancel"?"ثبت لغو جلسه":"ثبت زمان جدید و تعویق"}</button></section>}
   <section className="mt-6 rounded-2xl border border-[#1A3537]/10 bg-white p-6"><h2 className="font-black">مهمانان جلسه</h2>{guests.length?<ul className="mt-4 grid gap-2 sm:grid-cols-2">{guests.map(g=><li key={g.id} className="rounded-xl bg-[#EEEFE3] px-4 py-3 text-sm">{g.guest_name}</li>)}</ul>:<p className="mt-3 text-sm text-[#818169]">مهمانی برای این جلسه ثبت نشده است.</p>}</section>
   <section className="mt-6 rounded-2xl border border-[#1A3537]/10 bg-white p-6"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-black">اقدامات و مصوبات مرتبط</h2><button onClick={()=>router.push(`/dashboard/meetings/${params.id}/reports`)} className="rounded-xl bg-[#EEEFE3] px-4 py-2 text-xs font-bold text-[#17794F]">مشاهده سوابق گزارش‌ها</button></div>{actions.length?<div className="mt-4 space-y-3">{actions.map(a=><article key={a.id} className="rounded-xl border border-[#1A3537]/10 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">{a.title}</h3><span className="rounded-full bg-[#EEEFE3] px-3 py-1 text-xs font-bold text-[#17794F]">{actionLabels[a.status]||a.status}</span></div><p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-[#6B7280]">{a.description}</p><div className="mt-3 flex flex-wrap gap-4 text-xs text-[#818169]"><span>اولویت: {priorityLabels[a.priority]||a.priority}</span>{a.due_at&&<span>مهلت: {new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeZone:"Asia/Tehran"}).format(new Date(a.due_at))}</span>}</div></article>)}</div>:<p className="mt-3 text-sm text-[#818169]">اقدامی برای این جلسه ثبت نشده است.</p>}</section>
  </>}
 </div></main>
}
