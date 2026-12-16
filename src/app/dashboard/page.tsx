"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { LineChart } from "@/components/charts/line-chart";
import { MiniLineSparkline } from "@/components/charts/mini-line-sparkline";
import {
  RingChart,
  Ring,
  RingCenter,
  Legend,
  LegendItemComponent,
  LegendMarker,
  LegendLabel,
  LegendValue,
  LegendProgress,
  type RingData,
} from "@/components/charts/ring-chart";
import { useRealtimeRefresh } from "@/hooks/use-realtime-refresh";

const LIVE_TABLES = ["meetings", "actions", "user_roles", "profiles"] as const;

type Role = "director_general" | "responsible_expert" | "followup_expert";
type Meeting = { id: string; subject: string; meeting_date: string; start_time: string; status: string };
type Action = { id: string; title: string; due_at: string | null; status: string; priority: string };
type ChartMeeting = { id: string; meeting_date: string; status: string };
type ChartAction = { id: string; status: string; priority: string; due_at: string | null };
type DashboardOverview = {
  profile?: { full_name?: string | null } | null;
  role?: Role | null;
  stats?: { meetings?: number; pending?: number; actions?: number; overdue?: number };
  meetings?: Meeting[];
  actions?: Action[];
  chartMeetings?: ChartMeeting[];
  chartActions?: ChartAction[];
};
const roleLabels: Record<Role,string> = { director_general:"مدیرکل", responsible_expert:"کارشناس مسئول", followup_expert:"کارشناس پیگیری" };
const statusLabels: Record<string,string> = { pending_approval:"در انتظار تأیید", returned_for_revision:"نیازمند اصلاح", scheduled:"برنامه‌ریزی‌شده", in_progress:"در حال برگزاری", completed:"برگزارشده", in_follow_up:"در حال پیگیری", closed:"خاتمه‌یافته", cancelled:"لغوشده", postponed:"به تعویق افتاده", rejected:"ردشده", submitted_for_review:"در انتظار بررسی نهایی", returned:"بازگشت برای اصلاح", in_progress_action:"در حال انجام" };
const priorityLabels: Record<string,string> = { urgent:"فوری", high:"بالا", normal:"عادی", low:"پایین" };
const actionStatusLabels: Record<string,string> = { assigned:"ارجاع‌شده", in_progress:"در حال انجام", returned:"بازگشت برای اصلاح", submitted_for_review:"در انتظار بررسی نهایی", completed:"تکمیل‌شده" };
const ringColors = ["#17794F", "#F36241", "#397C8A", "#8B78B8", "#D39A3D", "#6B8F71", "#9B6A58"];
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
  const [chartMeetings,setChartMeetings] = useState<ChartMeeting[]>([]);
  const [chartActions,setChartActions] = useState<ChartAction[]>([]);
  const [stats,setStats] = useState({meetings:0,pending:0,actions:0,overdue:0});
  const [loading,setLoading] = useState(true);
  const [hoveredMeetingRing, setHoveredMeetingRing] = useState<number | null>(null);
  const [hoveredActionRing, setHoveredActionRing] = useState<number | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("get_dashboard_overview");
    if (error || !data) {
      setLoading(false);
      return;
    }
    const overview = data as DashboardOverview;
    setName(overview.profile?.full_name || "کاربر گرامی");
    setRole(overview.role || null);
    setMeetings(overview.meetings || []);
    setActions(overview.actions || []);
    setChartMeetings(overview.chartMeetings || []);
    setChartActions(overview.chartActions || []);
    setStats({
      meetings: overview.stats?.meetings ?? 0,
      pending: overview.stats?.pending ?? 0,
      actions: overview.stats?.actions ?? 0,
      overdue: overview.stats?.overdue ?? 0,
    });
    setLoading(false);
  },[supabase]);

  useEffect(() => { void load(); },[load]);
  useRealtimeRefresh(LIVE_TABLES,load);

    const visibleShortcuts = shortcuts.filter(item => role && item.roles.includes(role));
  const monthSeries = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 6 }, (_, index) => {
      const month = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (5 - index), 15, 12));
      const key = `${month.getUTCFullYear()}-${String(month.getUTCMonth() + 1).padStart(2, "0")}`;
      return {
        key,
        label: new Intl.DateTimeFormat("fa-IR-u-ca-persian", { month: "short", timeZone: "Asia/Tehran" }).format(month),
        count: chartMeetings.filter((meeting) => meeting.meeting_date.slice(0, 7) === key).length,
      };
    });
  }, [chartMeetings]);
  const meetingStatusSeries = useMemo(() => {
    const counts = new Map<string, number>();
    chartMeetings.forEach((meeting) => counts.set(meeting.status, (counts.get(meeting.status) || 0) + 1));
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [chartMeetings]);
  const actionStatusSeries = useMemo(() => {
    const counts = new Map<string, number>();
    chartActions.forEach((action) => counts.set(action.status, (counts.get(action.status) || 0) + 1));
    return [...counts.entries()].sort((a, b) => b[1] - a[1]);
  }, [chartActions]);
  const meetingRingData = useMemo<RingData[]>(() => meetingStatusSeries.map(([key, value], index) => ({
    label: statusLabels[key] || "وضعیت نامشخص",
    value,
    maxValue: Math.max(chartMeetings.length, 1),
    color: ringColors[index % ringColors.length],
  })), [meetingStatusSeries, chartMeetings.length]);
  const actionRingData = useMemo<RingData[]>(() => actionStatusSeries.map(([key, value], index) => ({
    label: actionStatusLabels[key] || "وضعیت نامشخص",
    value,
    maxValue: Math.max(chartActions.length, 1),
    color: ringColors[index % ringColors.length],
  })), [actionStatusSeries, chartActions.length]);
  const trendSeries = useMemo(() => {
    const now = new Date();
    const months = Array.from({ length: 6 }, (_, index) => {
      const month = new Date(now.getFullYear(), now.getMonth() - (5 - index), 1);
      return `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
    });
    const pendingStatuses = new Set(["pending_approval", "returned_for_revision", "submitted_for_review"]);
    return {
      meetings: months.map((key) => chartMeetings.filter((item) => item.meeting_date.slice(0, 7) === key).length),
      pending: months.map((key) => chartMeetings.filter((item) => item.meeting_date.slice(0, 7) === key && pendingStatuses.has(item.status)).length),
      actions: months.map((key) => chartActions.filter((item) => item.due_at?.slice(0, 7) === key && item.status !== "completed").length),
      overdue: months.map((key) => chartActions.filter((item) => item.due_at !== null && item.due_at.slice(0, 7) === key && item.due_at < now.toISOString() && item.status !== "completed").length),
    };
  }, [chartMeetings, chartActions]);
  const statsCards = role === "followup_expert"
    ? [{label:"وظایف باز من",value:stats.actions,detail:"اقدامات تکمیل‌نشده",tone:"green",trend:trendSeries.actions},{label:"مهلت‌های گذشته",value:stats.overdue,detail:"نیازمند پیگیری فوری",tone:"coral",trend:trendSeries.overdue},{label:"جلسات مرتبط",value:stats.meetings,detail:"جلسات قابل مشاهده",tone:"ink",trend:trendSeries.meetings}]
    : [{label:"کل جلسات",value:stats.meetings,detail:"جلسات قابل دسترس در سامانه",tone:"ink",trend:trendSeries.meetings},{label:"در انتظار بررسی",value:stats.pending,detail:"درخواست‌های نیازمند تصمیم",tone:"coral",trend:trendSeries.pending},{label:"اقدامات باز",value:stats.actions,detail:"مصوبات تکمیل‌نشده",tone:"green",trend:trendSeries.actions},{label:"مهلت‌های گذشته",value:stats.overdue,detail:"اقدامات عقب‌افتاده",tone:"coral",trend:trendSeries.overdue}];
  return <div className="space-y-7">
    <section className="flex flex-wrap items-end justify-between gap-5 border-b border-[#1A3537]/10 pb-6">
      <div><p className="text-sm font-bold text-[#17794F]">میز کار سازمانی</p><h1 className="mt-2 text-2xl font-black sm:text-3xl">سلام، {name}</h1><p className="mt-2 text-sm text-[#68756D]">{role ? `داشبورد ${roleLabels[role]} · نمای عملیاتی و به‌روز` : "در حال بررسی سطح دسترسی شما"}</p></div>
      {role && <span className="rounded-full border border-[#17794F]/20 bg-[#F3F5F1] px-4 py-2 text-xs font-bold text-[#17794F]">{roleLabels[role]}</span>}
    </section>
    {loading ? <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[1,2,3,4].map(x=><div key={x} className="h-28 animate-pulse rounded-2xl bg-[#F3F5F1]"/>)}</div> : <>
      <section className={`grid gap-4 ${statsCards.length===3?"md:grid-cols-3":"sm:grid-cols-2 xl:grid-cols-4"}`}>
        {statsCards.map(card=><article key={card.label} className="overflow-hidden rounded-2xl border border-[#1A3537]/10 bg-white p-5">
          <div className="flex items-center justify-between"><p className="text-xs font-semibold text-[#68756D]">{card.label}</p><span className={`h-2.5 w-2.5 rounded-full ${card.tone==="coral"?"bg-[#F36241]":card.tone==="green"?"bg-[#17794F]":"bg-[#1A3537]"}`}/></div>
          <p className="mt-3 text-3xl font-black tabular-nums">{new Intl.NumberFormat("fa-IR").format(card.value)}</p>
          <div className="mt-2"><MiniLineSparkline data={card.trend} color={card.tone==="coral"?"#F36241":card.tone==="green"?"#17794F":"#397C8A"} label={`روند شش‌ماهه ${card.label}`} /></div>
          <p className="mt-1 text-[11px] text-[#68756D]">{card.detail}</p>
        </article>)}
      </section>
      <section className="grid gap-4 xl:grid-cols-[1.15fr_.85fr]" aria-label="نمودارهای تحلیلی داشبورد">
        <LineChart
          data={monthSeries.map((item, index) => ({
            month: item.label,
            meetings: item.count,
            pending: trendSeries.pending[index] ?? 0,
            actions: trendSeries.actions[index] ?? 0,
            overdue: trendSeries.overdue[index] ?? 0,
          }))}
          x="month"
          series={[
            { key: "meetings", label: "کل جلسات", color: "#17794F" },
            { key: "pending", label: "در انتظار بررسی", color: "#F36241" },
            { key: "actions", label: "اقدامات باز", color: "#397C8A" },
            { key: "overdue", label: "مهلت‌های گذشته", color: "#8B78B8" },
          ]}
          title="روند ماهانه جلسات و اقدامات"
          description="مقایسه چهار شاخص عملیاتی در شش ماه اخیر؛ با امکان انتخاب و پنهان‌کردن هر خط از راهنمای نمودار"
          curve="monotone"
          domain="zero"
          height={270}
          dots
          legend={false}
          animate
        />
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-1">
          <article className="rounded-2xl border border-[#1A3537]/10 bg-white p-4">
            <div className="mb-3">
              <h2 className="text-sm font-black">توزیع وضعیت جلسات</h2>
              <p className="mt-1 text-[11px] text-[#68756D]">ترکیب جلسات در محدوده دسترسی شما</p>
            </div>
            {meetingRingData.length === 0 ? <p className="py-8 text-center text-xs text-[#68756D]">داده‌ای برای نمایش وجود ندارد.</p> : (
              <div className="grid items-center gap-3 sm:grid-cols-[190px_minmax(0,1fr)]">
                <RingChart data={meetingRingData} size={190} strokeWidth={11} ringGap={5} baseInnerRadius={27} hoveredIndex={hoveredMeetingRing} onHoverChange={setHoveredMeetingRing}>
                  {meetingRingData.map((item, index) => <Ring key={item.label} index={index} />)}
                  <RingCenter defaultLabel="کل جلسات" />
                </RingChart>
                <Legend items={meetingRingData} hoveredIndex={hoveredMeetingRing} onHoverChange={setHoveredMeetingRing} className="gap-1">
                  <LegendItemComponent>
                    <LegendMarker />
                    <LegendLabel />
                    <LegendValue showPercentage />
                    <div className="col-span-full"><LegendProgress /></div>
                  </LegendItemComponent>
                </Legend>
              </div>
            )}
          </article>
          <article className="rounded-2xl border border-[#1A3537]/10 bg-white p-4">
            <div className="mb-3">
              <h2 className="text-sm font-black">توزیع وضعیت اقدامات</h2>
              <p className="mt-1 text-[11px] text-[#68756D]">ترکیب اقدامات و مصوبات قابل پیگیری</p>
            </div>
            {actionRingData.length === 0 ? <p className="py-8 text-center text-xs text-[#68756D]">داده‌ای برای نمایش وجود ندارد.</p> : (
              <div className="grid items-center gap-3 sm:grid-cols-[190px_minmax(0,1fr)]">
                <RingChart data={actionRingData} size={190} strokeWidth={11} ringGap={5} baseInnerRadius={27} hoveredIndex={hoveredActionRing} onHoverChange={setHoveredActionRing}>
                  {actionRingData.map((item, index) => <Ring key={item.label} index={index} />)}
                  <RingCenter defaultLabel="کل اقدامات" />
                </RingChart>
                <Legend items={actionRingData} hoveredIndex={hoveredActionRing} onHoverChange={setHoveredActionRing} className="gap-1">
                  <LegendItemComponent>
                    <LegendMarker />
                    <LegendLabel />
                    <LegendValue showPercentage />
                    <div className="col-span-full"><LegendProgress /></div>
                  </LegendItemComponent>
                </Legend>
              </div>
            )}
          </article>
        </div>
      </section>
      <section className="grid gap-6 xl:grid-cols-[1.15fr_.85fr]">
        <article className="rounded-2xl border border-[#1A3537]/10 bg-white">
          <div className="flex items-center justify-between border-b border-[#1A3537]/10 p-5"><div><h2 className="font-black">جلسات پیش‌رو</h2><p className="mt-1 text-xs text-[#68756D]">نزدیک‌ترین جلسات قابل مشاهده</p></div><Link href="/dashboard/meetings/list" className="text-xs font-bold text-[#17794F]">همه جلسات ←</Link></div>
          {meetings.length===0?<p className="p-8 text-center text-sm text-[#68756D]">جلسه‌ای برای نمایش وجود ندارد.</p>:<div className="divide-y divide-[#1A3537]/10">{meetings.map(m=><div key={m.id} className="flex flex-wrap items-center justify-between gap-3 p-4"><div><p className="text-sm font-bold">{m.subject}</p><p className="mt-1 text-xs text-[#68756D]">{dateLabel(m.meeting_date)} · {m.start_time.slice(0,5)}</p></div><span className="rounded-full bg-[#F3F5F1] px-3 py-1.5 text-[11px] font-semibold text-[#17794F]">{statusLabels[m.status]||"وضعیت نامشخص"}</span></div>)}</div>}
        </article>
        <article className="rounded-2xl border border-[#1A3537]/10 bg-white">
          <div className="flex items-center justify-between border-b border-[#1A3537]/10 p-5"><div><h2 className="font-black">{role==="followup_expert"?"وظایف من":"اقدامات باز"}</h2><p className="mt-1 text-xs text-[#68756D]">اولویت با نزدیک‌ترین مهلت‌ها</p></div><Link href="/dashboard/my-actions" className="text-xs font-bold text-[#17794F]">مشاهده همه ←</Link></div>
          {actions.length===0?<p className="p-8 text-center text-sm text-[#68756D]">اقدام بازی برای نمایش وجود ندارد.</p>:<div className="divide-y divide-[#1A3537]/10">{actions.map(a=><div key={a.id} className="p-4"><div className="flex items-start justify-between gap-3"><p className="text-sm font-bold leading-6">{a.title}</p><span className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-bold ${a.priority==="urgent"?"bg-[#F36241]/10 text-[#B7472E]":"bg-[#F3F5F1] text-[#17794F]"}`}>{priorityLabels[a.priority]||"نامشخص"}</span></div><p className="mt-2 text-[11px] text-[#68756D]">{a.due_at?new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeZone:"Asia/Tehran"}).format(new Date(a.due_at)):"بدون مهلت"} · {statusLabels[a.status]||"وضعیت نامشخص"}</p></div>)}</div>}
        </article>
      </section>
      <section><div className="mb-4"><h2 className="text-lg font-black">دسترسی‌های کاری</h2><p className="mt-1 text-xs text-[#68756D]">امکانات متناسب با مسئولیت سازمانی شما</p></div><div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{visibleShortcuts.map(item=><Link key={item.href} href={item.href} className="group rounded-2xl border border-[#1A3537]/10 bg-white p-4 transition hover:border-[#17794F]/40 hover:bg-[#F3F5F1]/60"><div className="flex items-center justify-between"><h3 className="text-sm font-black">{item.title}</h3><span className="text-[#17794F] transition group-hover:-translate-x-1">←</span></div><p className="mt-2 text-xs leading-6 text-[#68756D]">{item.description}</p></Link>)}</div></section>
    </>}
  </div>;
}
