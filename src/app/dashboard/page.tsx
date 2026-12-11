"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Role = "director_general" | "responsible_expert" | "followup_expert";
type Meeting = { id: string; subject: string; meeting_date: string; start_time: string; status: string };
type Action = { id: string; title: string; due_at: string | null; status: string; priority: string };
const roleLabels: Record<Role,string> = { director_general:"مدیرکل", responsible_expert:"کارشناس مسئول", followup_expert:"کارشناس پیگیری" };
const statusLabels: Record<string,string> = { pending_approval:"در انتظار تأیید", returned_for_revision:"نیازمند اصلاح", scheduled:"برنامه‌ریزی‌شده", in_progress:"در حال برگزاری", completed:"تکمیل‌شده", cancelled:"لغوشده", postponed:"به تعویق افتاده", rejected:"ردشده", submitted_for_review:"در انتظار بررسی نهایی", returned:"بازگشت برای اصلاح", in_progress_action:"در حال انجام" };
const priorityLabels: Record<string,string> = { urgent:"فوری", high:"بالا", normal:"عادی", low:"پایین" };
const dateLabel = (value:string) => new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeZone:"Asia/Tehran"}).format(new Date(value+"T12:00:00"));
const shortcuts = [
  { title:"جلسات", description:"برنامه، وضعیت و جزئیات جلسات", href:"/dashboard/meetings/list", roles:["director_general","responsible_expert","followup_expert"] },
  { title:"ثبت جلسه", description:"ثبت و برنامه‌ریزی جلسه جدید", href:"/dashboard/meetings", roles:["director_general","responsible_expert","followup_expert"] },
  { title:"اقدامات و مصوبات", description:"وظایف، مهلت‌ها و گزارش پیشرفت", href:"/dashboard/my-actions", roles:["director_general","responsible_expert","followup_expert"] },
  { title:"گفت‌وگوها", description:"گفت‌وگوی خصوصی و اتاق عمومی کارکنان", href:"/dashboard/chat", roles:["director_general","responsible_expert","followup_expert"] },
  { title:"بررسی درخواست‌ها", description:"تصمیم‌گیری درباره درخواست جلسات", href:"/dashboard/reviews", roles:["director_general","responsible_expert"] },
  { title:"مدیریت اقدامات", description:"ایجاد و ارجاع اقدامات جلسه", href:"/dashboard/action-management", roles:["director_general","responsible_expert"] },
  { title:"گزارش‌گیری", description:"فیلتر، پیش‌نمایش و دریافت خروجی", href:"/dashboard/exports", roles:["director_general"] },
  { title:"مدیریت کاربران", description:"تأیید عضویت و تعیین نقش", href:"/dashboard/director", roles:["director_general"] },
];
export default function DashboardPage() {
  const supabase = useMemo(() => createClient(), []);
  const [name,setName] = useState("کاربر گرامی");
  const [role,setRole] = useState<Role|null>(null);
  const [meetings,setMeetings] = useState<Meeting[]>([]);
  const [actions,setActions] = useState<Action[]>([]);
  const [stats,setStats] = useState({meetings:0,pending:0,actions:0,overdue:0});
  const [loading,setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    (async () => {
      const {data:{user}} = await supabase.auth.getUser();
      if (!user) return;
      const [{data:profile},{data:roles},{count:meetingCount},{count:pendingCount},{count:actionCount},{count:overdueCount},{data:meetingRows},{data:actionRows}] = await Promise.all([
        supabase.from("profiles").select("full_name").eq("id",user.id).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id",user.id).eq("is_active",true).limit(1),
        supabase.from("meetings").select("id",{count:"exact",head:true}),
        supabase.from("meetings").select("id",{count:"exact",head:true}).in("status",["pending_approval","returned_for_revision"]),
        supabase.from("actions").select("id",{count:"exact",head:true}).neq("status","completed"),
        supabase.from("actions").select("id",{count:"exact",head:true}).lt("due_at",new Date().toISOString()).neq("status","completed"),
        supabase.from("meetings").select("id,subject,meeting_date,start_time,status").order("meeting_date",{ascending:true}).limit(5),
        supabase.from("actions").select("id,title,due_at,status,priority").neq("status","completed").order("due_at",{ascending:true}).limit(5),
      ]);
      if (!alive) return;
      setName(profile?.full_name || "کاربر گرامی");
      const currentRole = (roles?.[0]?.role || null) as Role|null;
      setRole(currentRole);
      setMeetings((meetingRows || []) as Meeting[]);
      setActions((actionRows || []) as Action[]);
      setStats({meetings:meetingCount||0,pending:pendingCount||0,actions:actionCount||0,overdue:overdueCount||0});
      setLoading(false);
    })();
    return () => { alive=false; };
  },[supabase]);
  const visibleShortcuts = shortcuts.filter(item => role && item.roles.includes(role));
  const statsCards = role === "followup_expert"
    ? [{label:"وظایف باز من",value:stats.actions,detail:"اقدامات تکمیل‌نشده",tone:"green"},{label:"مهلت‌های گذشته",value:stats.overdue,detail:"نیازمند پیگیری فوری",tone:"coral"},{label:"جلسات مرتبط",value:stats.meetings,detail:"جلسات قابل مشاهده",tone:"ink"}]
    : [{label:"کل جلسات",value:stats.meetings,detail:"جلسات قابل دسترس در سامانه",tone:"ink"},{label:"در انتظار بررسی",value:stats.pending,detail:"درخواست‌های نیازمند تصمیم",tone:"coral"},{label:"اقدامات باز",value:stats.actions,detail:"مصوبات تکمیل‌نشده",tone:"green"},{label:"مهلت‌های گذشته",value:stats.overdue,detail:"اقدامات عقب‌افتاده",tone:"coral"}];
  return <div className="space-y-7">
    <section className="flex flex-wrap items-end justify-between gap-5 border-b border-[#1A3537]/10 pb-6">
      <div><p className="text-sm font-bold text-[#17794F]">میز کار سازمانی</p><h1 className="mt-2 text-2xl font-black sm:text-3xl">سلام، {name}</h1><p className="mt-2 text-sm text-[#68756D]">{role ? `داشبورد ${roleLabels[role]} · نمای عملیاتی و به‌روز` : "در حال بررسی سطح دسترسی شما"}</p></div>
      {role && <span className="rounded-full border border-[#17794F]/20 bg-[#F3F5F1] px-4 py-2 text-xs font-bold text-[#17794F]">{roleLabels[role]}</span>}
    </section>
    {loading ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[1,2,3,4].map(x=><div key={x} className="h-28 animate-pulse rounded-2xl bg-[#F3F5F1]"/>)}</div> : <>
      <section className={`grid gap-4 ${statsCards.length===3?"md:grid-cols-3":"sm:grid-cols-2 xl:grid-cols-4"}`}>
        {statsCards.map(card=><article key={card.label} className="rounded-2xl border border-[#1A3537]/10 bg-white p-5">
          <div className="flex items-center justify-between"><p className="text-xs font-semibold text-[#68756D]">{card.label}</p><span className={`h-2.5 w-2.5 rounded-full ${card.tone==="coral"?"bg-[#F36241]":card.tone==="green"?"bg-[#17794F]":"bg-[#1A3537]"}`}/></div>
          <p className="mt-4 text-3xl font-black tabular-nums">{new Intl.NumberFormat("fa-IR").format(card.value)}</p><p className="mt-2 text-[11px] text-[#68756D]">{card.detail}</p>
        </article>)}
      </section>
      <section className="grid gap-6 xl:grid-cols-[1.15fr_.85fr]">
        <article className="rounded-2xl border border-[#1A3537]/10 bg-white">
          <div className="flex items-center justify-between border-b border-[#1A3537]/10 p-5"><div><h2 className="font-black">جلسات پیش‌رو</h2><p className="mt-1 text-xs text-[#68756D]">نزدیک‌ترین جلسات قابل مشاهده</p></div><Link href="/dashboard/meetings/list" className="text-xs font-bold text-[#17794F]">همه جلسات ←</Link></div>
          {meetings.length===0?<p className="p-8 text-center text-sm text-[#68756D]">جلسه‌ای برای نمایش وجود ندارد.</p>:<div className="divide-y divide-[#1A3537]/10">{meetings.map(m=><div key={m.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="text-sm font-bold">{m.subject}</p><p className="mt-1 text-xs text-[#68756D]">{dateLabel(m.meeting_date)} · {m.start_time.slice(0,5)}</p></div><span className="rounded-full bg-[#F3F5F1] px-3 py-1.5 text-[11px] font-semibold text-[#17794F]">{statusLabels[m.status]||m.status}</span></div>)}</div>}
        </article>
        <article className="rounded-2xl border border-[#1A3537]/10 bg-white">
          <div className="flex items-center justify-between border-b border-[#1A3537]/10 p-5"><div><h2 className="font-black">{role==="followup_expert"?"وظایف من":"اقدامات باز"}</h2><p className="mt-1 text-xs text-[#68756D]">اولویت با نزدیک‌ترین مهلت‌ها</p></div><Link href="/dashboard/my-actions" className="text-xs font-bold text-[#17794F]">مشاهده همه ←</Link></div>
          {actions.length===0?<p className="p-8 text-center text-sm text-[#68756D]">اقدام بازی برای نمایش وجود ندارد.</p>:<div className="divide-y divide-[#1A3537]/10">{actions.map(a=><div key={a.id} className="p-4"><div className="flex items-start justify-between gap-3"><p className="text-sm font-bold leading-6">{a.title}</p><span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${a.priority==="urgent"?"bg-[#F36241]/10 text-[#B7472E]":"bg-[#F3F5F1] text-[#17794F]"}`}>{priorityLabels[a.priority]||a.priority}</span></div><p className="mt-2 text-[11px] text-[#68756D]">{a.due_at?new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeZone:"Asia/Tehran"}).format(new Date(a.due_at)):"بدون مهلت"} · {statusLabels[a.status]||a.status}</p></div>)}</div>}
        </article>
      </section>
      <section><div className="mb-4"><h2 className="text-lg font-black">دسترسی‌های کاری</h2><p className="mt-1 text-xs text-[#68756D]">امکانات متناسب با مسئولیت سازمانی شما</p></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{visibleShortcuts.map(item=><Link key={item.href} href={item.href} className="group rounded-2xl border border-[#1A3537]/10 bg-white p-4 transition hover:border-[#17794F]/40 hover:bg-[#F3F5F1]/60"><div className="flex items-center justify-between"><h3 className="text-sm font-black">{item.title}</h3><span className="text-[#17794F] transition group-hover:-translate-x-1">←</span></div><p className="mt-2 text-xs leading-6 text-[#68756D]">{item.description}</p></Link>)}</div></section>
    </>}
  </div>;
}
