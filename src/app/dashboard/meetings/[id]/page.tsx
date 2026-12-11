"use client";

import {useEffect,useState} from "react";
import {useParams,useRouter} from "next/navigation";
import {createClient} from "@/lib/supabase/client";

type Meeting={id:string;meeting_date:string;start_time:string;subject:string;description:string|null;status:string;created_by:string;created_at:string};
type Guest={id:string;guest_name:string};
type Action={id:string;title:string;description:string;due_at:string|null;priority:string;status:string};
const statusLabels:Record<string,string>={pending_approval:"در انتظار تأیید",returned_for_revision:"برگشت برای اصلاح",scheduled:"برنامه‌ریزی‌شده",in_progress:"در حال برگزاری",completed:"برگزارشده",cancelled:"لغوشده",postponed:"به تعویق افتاده",rejected:"ردشده"};
const priorityLabels:Record<string,string>={urgent:"فوری",high:"بالا",normal:"عادی",low:"پایین"};
const actionLabels:Record<string,string>={assigned:"ارجاع‌شده",in_progress:"در حال انجام",returned:"برگشت برای اصلاح",submitted_for_review:"در انتظار بررسی نهایی",completed:"تکمیل‌شده"};
export default function MeetingDetailsPage(){
 const params=useParams<{id:string}>();const router=useRouter();
 const [meeting,setMeeting]=useState<Meeting|null>(null);const [guests,setGuests]=useState<Guest[]>([]);const [actions,setActions]=useState<Action[]>([]);
 const [loading,setLoading]=useState(true);const [error,setError]=useState("");
 useEffect(()=>{let alive=true;const supabase=createClient();(async()=>{
  const {data:{user}}=await supabase.auth.getUser();if(!user){router.replace("/login");return;}
  const {data:m,error:me}=await supabase.from("meetings").select("id,meeting_date,start_time,subject,description,status,created_by,created_at").eq("id",params.id).maybeSingle();
  if(!alive)return;if(me||!m){setError("جلسه یافت نشد یا دسترسی مشاهده آن برای حساب شما مجاز نیست.");setLoading(false);return;}
  setMeeting(m as Meeting);
  const [g,a]=await Promise.all([
   supabase.from("meeting_guests").select("id,guest_name").eq("meeting_id",params.id),
   supabase.from("actions").select("id,title,description,due_at,priority,status").eq("meeting_id",params.id).order("due_at",{ascending:true,nullsFirst:false})
  ]);
  if(!alive)return;if(!g.error)setGuests((g.data||[]) as Guest[]);if(!a.error)setActions((a.data||[]) as Action[]);
  setLoading(false);
 })();return()=>{alive=false}},[params.id,router]);
 const dateLabel=(value:string)=>new Intl.DateTimeFormat("fa-IR",{dateStyle:"full",timeZone:"Asia/Tehran"}).format(new Date(value+"T12:00:00"));
 return <main className="min-h-screen px-5 py-8 sm:px-8"><div className="mx-auto max-w-5xl">
  <button onClick={()=>router.push("/dashboard/meetings/list")} className="text-sm font-bold text-[#17794F]">← بازگشت به فهرست جلسات</button>
  {loading?<p className="py-16 text-center text-sm text-[#818169]">در حال دریافت اطلاعات جلسه…</p>:error?<p role="alert" className="mt-6 rounded-2xl bg-red-50 p-5 text-sm text-red-700">{error}</p>:meeting&&<>
   <header className="mt-6 rounded-3xl bg-[#1A3537] p-7 text-[#FFFAF0] sm:p-9"><div className="flex flex-wrap items-center justify-between gap-3"><span className="rounded-full bg-white/10 px-3 py-2 text-xs font-bold">{statusLabels[meeting.status]||meeting.status}</span><span className="text-xs text-white/65">شناسه: <b dir="ltr">{meeting.id.slice(0,8)}</b></span></div><h1 className="mt-5 text-2xl font-black leading-10 sm:text-3xl">{meeting.subject}</h1><p className="mt-3 text-sm text-white/75">{dateLabel(meeting.meeting_date)} · ساعت {meeting.start_time.slice(0,5)}</p></header>
   <section className="mt-6 rounded-2xl border border-[#1A3537]/10 bg-white p-6"><h2 className="font-black">توضیحات جلسه</h2><p className="mt-3 whitespace-pre-wrap text-sm leading-8 text-[#6B7280]">{meeting.description||"برای این جلسه توضیحی ثبت نشده است."}</p></section>
   <section className="mt-6 rounded-2xl border border-[#1A3537]/10 bg-white p-6"><h2 className="font-black">مهمانان جلسه</h2>{guests.length?<ul className="mt-4 grid gap-2 sm:grid-cols-2">{guests.map(g=><li key={g.id} className="rounded-xl bg-[#EEEFE3] px-4 py-3 text-sm">{g.guest_name}</li>)}</ul>:<p className="mt-3 text-sm text-[#818169]">مهمانی برای این جلسه ثبت نشده است.</p>}</section>
   <section className="mt-6 rounded-2xl border border-[#1A3537]/10 bg-white p-6"><div className="flex flex-wrap items-center justify-between gap-3"><h2 className="font-black">اقدامات و مصوبات مرتبط</h2><button onClick={()=>router.push(`/dashboard/meetings/${params.id}/reports`)} className="rounded-xl bg-[#EEEFE3] px-4 py-2 text-xs font-bold text-[#17794F]">مشاهده سوابق گزارش‌ها</button></div>{actions.length?<div className="mt-4 space-y-3">{actions.map(a=><article key={a.id} className="rounded-xl border border-[#1A3537]/10 p-4"><div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold">{a.title}</h3><span className="rounded-full bg-[#EEEFE3] px-3 py-1 text-xs font-bold text-[#17794F]">{actionLabels[a.status]||a.status}</span></div><p className="mt-2 whitespace-pre-wrap text-sm leading-7 text-[#6B7280]">{a.description}</p><div className="mt-3 flex flex-wrap gap-4 text-xs text-[#818169]"><span>اولویت: {priorityLabels[a.priority]||a.priority}</span>{a.due_at&&<span>مهلت: {new Intl.DateTimeFormat("fa-IR",{dateStyle:"medium",timeZone:"Asia/Tehran"}).format(new Date(a.due_at))}</span>}</div></article>)}</div>:<p className="mt-3 text-sm text-[#818169]">اقدامی برای این جلسه ثبت نشده است.</p>}</section>
  </>}
 </div></main>
}
