"use client";

import Link from "next/link";
import { getMeetingStatusColor, getMeetingOverlapTitles } from "@/lib/calendar-utils";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import MonthlyJalaliCalendar from "@/components/dashboard/monthly-jalali-calendar";
import MeetingRowActions from "@/components/dashboard/meeting-row-actions";
import { createClient } from "@/lib/supabase/client";
import { BarChart } from "@/components/charts/bar-chart";
import { LineChart } from "@/components/charts/line-chart";
import { Activity, ArrowLeft, BarChart3, CalendarDays, ChevronDown, ClipboardCheck, ClipboardList, History, Plus, ShieldCheck } from "lucide-react";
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
type DayMeeting = { id: string; subject: string; meeting_date: string; start_time: string; end_time: string; location: string | null; description: string | null; status: string; is_public: boolean };
type Action = { id: string; title: string; due_at: string | null; status: string; priority: string };
type ChartMeeting = { id: string; meeting_date: string; status: string };
type ChartAction = { id: string; status: string; priority: string; due_at: string | null };
type DashboardOverview = {
  profile?: { full_name?: string | null } | null;
  role?: Role | null;
  stats?: { meetings?: number; pending?: number; actions?: number; overdue?: number };
  actions?: Action[];
  chartMeetings?: ChartMeeting[];
  chartActions?: ChartAction[];
};
const roleLabels: Record<Role,string> = { director_general:"مدیرکل", responsible_expert:"کارشناس مسئول", followup_expert:"کارشناس پیگیری" };
const statusLabels: Record<string,string> = { pending_approval:"در انتظار تأیید", returned_for_revision:"نیازمند اصلاح", revision_submitted:"اصلاح‌شده؛ آماده بررسی", scheduled:"برنامه‌ریزی‌شده", in_progress:"در حال برگزاری", completed:"برگزارشده", in_follow_up:"در حال پیگیری", closed:"خاتمه‌یافته", cancelled:"لغوشده", postponed:"به تعویق افتاده", rejected:"ردشده", submitted_for_review:"در انتظار بررسی نهایی", returned:"بازگشت برای اصلاح", in_progress_action:"در حال انجام" };
const priorityLabels: Record<string,string> = { urgent:"فوری", high:"بالا", normal:"عادی", low:"پایین" };
const actionStatusLabels: Record<string,string> = { assigned:"ارجاع‌شده", in_progress:"در حال انجام", returned:"بازگشت برای اصلاح", submitted_for_review:"در انتظار بررسی نهایی", completed:"تکمیل‌شده" };
const ringColors = ["#17794F", "#F36241", "#397C8A", "#8B78B8", "#D39A3D", "#6B8F71", "#9B6A58"];
const dateLabel = (value:string) => new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeZone:"Asia/Tehran"}).format(new Date(value+"T12:00:00"));

export default function DashboardPage() {
  const supabase = useMemo(() => createClient(), []);
  const [role,setRole] = useState<Role|null>(null);
  const [userFullName, setUserFullName] = useState("");
  const [selectedDate, setSelectedDate] = useState(() => {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: "Asia/Tehran", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
    const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
    return `${part("year")}-${part("month")}-${part("day")}`;
  });
  const [dayMeetings, setDayMeetings] = useState<DayMeeting[]>([]);
  const [dayMeetingsLoading, setDayMeetingsLoading] = useState(false);
  const [dayMeetingsError, setDayMeetingsError] = useState("");
  const [calendarRefreshKey, setCalendarRefreshKey] = useState(0);
  const dayMeetingsRequestId = useRef(0);
  const [actions,setActions] = useState<Action[]>([]);
  const [chartMeetings,setChartMeetings] = useState<ChartMeeting[]>([]);
  const [chartActions,setChartActions] = useState<ChartAction[]>([]);
  const [stats,setStats] = useState({meetings:0,pending:0,actions:0,overdue:0});
  const [loading,setLoading] = useState(true);
  const [showCharts,setShowCharts] = useState(false);
  const [hoveredMeetingRing, setHoveredMeetingRing] = useState<number | null>(null);
  const [hoveredActionRing, setHoveredActionRing] = useState<number | null>(null);
  const load = useCallback(async () => {
    const { data, error } = await supabase.rpc("get_dashboard_overview");
    if (error || !data) {
      setLoading(false);
      return;
    }
    const overview = data as DashboardOverview;
    setRole(overview.role || null);
    setUserFullName((overview.profile?.full_name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2).join(" "));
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

  const loadDayMeetings = useCallback(async () => {
    const requestId = ++dayMeetingsRequestId.current;
    setDayMeetingsLoading(true);
    const { data, error } = await supabase
      .from("meetings")
      .select("id, subject, meeting_date, start_time, end_time, location, description, status, is_public")
      .eq("meeting_date", selectedDate)
      .order("start_time", { ascending: true });
    if (requestId !== dayMeetingsRequestId.current) return;
    if (error) {
      setDayMeetingsError("دریافت جلسات این تاریخ ممکن نشد.");
      setDayMeetings([]);
    } else {
      setDayMeetings((data ?? []) as DayMeeting[]);
      setDayMeetingsError("");
    }
    setDayMeetingsLoading(false);
  }, [supabase, selectedDate]);

  const refreshDashboard = useCallback(() => {
    void load();
    void loadDayMeetings();
    setCalendarRefreshKey((value) => value + 1);
  }, [load, loadDayMeetings]);

  useEffect(() => { void load(); },[load]);
  useEffect(() => { void loadDayMeetings(); }, [loadDayMeetings]);
  useRealtimeRefresh(LIVE_TABLES, refreshDashboard);

  // یک محور زمانی مشترک برای همه خطوط و نمودارهای کوچک؛ از اختلاف ماه‌ها در مرز منطقه زمانی جلوگیری می‌کند.
  const monthSeries = useMemo(() => {
    const now = new Date();
    return Array.from({ length: 6 }, (_, index) => {
      const month = new Date(now.getFullYear(), now.getMonth() - (5 - index), 15, 12);
      const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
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
    const now = Date.now();
    // تعریف «در انتظار بررسی» با آمار کارت مدیریتی و RPC یکسان نگه داشته شده است.
    const pendingStatuses = new Set(["pending_approval", "returned_for_revision", "revision_submitted"]);
    return {
      meetings: monthSeries.map((month) => month.count),
      pending: monthSeries.map((month) => chartMeetings.filter((item) => item.meeting_date.slice(0, 7) === month.key && pendingStatuses.has(item.status)).length),
      actions: monthSeries.map((month) => chartActions.filter((item) => item.due_at?.slice(0, 7) === month.key && item.status !== "completed").length),
      overdue: monthSeries.map((month) => chartActions.filter((item) => item.due_at !== null && item.due_at.slice(0, 7) === month.key && new Date(item.due_at).getTime() < now && item.status !== "completed").length),
    };
  }, [monthSeries, chartMeetings, chartActions]);
  const dayMeetingConflicts = useMemo(() => getMeetingOverlapTitles(dayMeetings), [dayMeetings]);
  const statsCards = role === "followup_expert"
    ? [{label:"وظایف باز من",value:stats.actions,detail:"اقدامات تکمیل‌نشده",tone:"green",icon:ClipboardCheck,trend:trendSeries.actions},{label:"مهلت‌های گذشته",value:stats.overdue,detail:"نیازمند پیگیری فوری",tone:"coral",icon:History,trend:trendSeries.overdue},{label:"جلسات مرتبط",value:stats.meetings,detail:"جلسات قابل مشاهده",tone:"ink",icon:CalendarDays,trend:trendSeries.meetings}]
    : [{label:"کل جلسات",value:stats.meetings,detail:"جلسات قابل دسترس در سامانه",tone:"ink",icon:CalendarDays,trend:trendSeries.meetings},{label:"در انتظار بررسی",value:stats.pending,detail:"درخواست‌های نیازمند تصمیم",tone:"coral",icon:ShieldCheck,trend:trendSeries.pending},{label:"اقدامات باز",value:stats.actions,detail:"مصوبات تکمیل‌نشده",tone:"green",icon:ClipboardCheck,trend:trendSeries.actions},{label:"مهلت‌های گذشته",value:stats.overdue,detail:"اقدامات عقب‌افتاده",tone:"coral",icon:History,trend:trendSeries.overdue}];
  return <div className="space-y-6 pb-5 sm:space-y-7">
    <section className="relative isolate overflow-hidden rounded-[28px] border border-[#D8E6DC] bg-gradient-to-l from-[#EAF3ED] via-[#F7FAF7] to-white px-5 py-5 shadow-[0_12px_34px_rgba(26,54,55,0.045)] sm:px-7 sm:py-6">
      <div aria-hidden="true" className="pointer-events-none absolute -left-10 -top-12 h-44 w-44 rounded-full bg-[#187A4F]/[0.07] blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-16 right-[38%] h-40 w-40 rounded-full bg-[#F26240]/[0.06] blur-3xl" />
      <div className="relative flex flex-wrap items-center justify-between gap-5">
        <div className="flex min-w-0 flex-1 items-center justify-start gap-4">
          <h1 className="min-w-0 text-right text-2xl font-black tracking-tight text-[#1A3637] sm:text-3xl">{userFullName || "نمای کلی"}</h1>
          {role && <span className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-xl border border-[#187A4F]/15 bg-white/85 px-3 py-2 text-xs font-bold text-[#187A4F]">
            <ShieldCheck size={15} aria-hidden="true" />
            <strong className="font-extrabold">{roleLabels[role]}</strong>
          </span>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCharts((visible) => !visible)}
            aria-expanded={showCharts}
            aria-controls="dashboard-charts"
            className="inline-flex h-11 min-h-11 items-center justify-center gap-2 rounded-lg border border-[#1A3637] bg-transparent px-4 py-0 text-xs font-semibold text-[#1A3637] transition-[transform,box-shadow,background-color,border-color] duration-[400ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:bg-white/70 hover:shadow-[0_12px_24px_-8px_rgba(26,54,55,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A3637] focus-visible:ring-offset-2 motion-reduce:transform-none motion-reduce:transition-none"
          >
            <BarChart3 size={16} aria-hidden="true" />
            نمودارها
            <ChevronDown size={14} aria-hidden="true" className={`transition-transform duration-200 ${showCharts ? "rotate-180" : ""}`} />
          </button>
          <Link href="/dashboard/meetings" className="inline-flex h-11 min-h-11 items-center justify-center gap-2 rounded-lg border border-[#187A4F] bg-[#187A4F] px-4 py-0 text-xs font-semibold text-white transition-[transform,box-shadow,background-color,border-color] duration-[400ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:border-[#126541] hover:bg-[#126541] hover:shadow-[0_12px_24px_-8px_rgba(24,122,79,0.5)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2 motion-reduce:transform-none motion-reduce:transition-none">
            <Plus size={16} aria-hidden="true" />
            ثبت جلسه
          </Link>
          <Link href="/dashboard/meetings/list" className="inline-flex h-11 min-h-11 items-center justify-center gap-2 rounded-lg border border-[#1A3637] bg-transparent px-4 py-0 text-xs font-semibold text-[#1A3637] transition-[transform,box-shadow,background-color,border-color] duration-[400ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:-translate-y-0.5 hover:bg-white/70 hover:shadow-[0_12px_24px_-8px_rgba(26,54,55,0.45)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1A3637] focus-visible:ring-offset-2 motion-reduce:transform-none motion-reduce:transition-none">
            <CalendarDays size={16} aria-hidden="true" />
            فهرست جلسات
          </Link>
        </div>
      </div>
    </section>

    {loading ? (showCharts ? (
      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" aria-label="در حال بارگذاری شاخص‌ها">
        {[1,2,3,4].map(x=><div key={x} className="h-36 animate-pulse rounded-[24px] border border-[#E6ECE7] bg-[#F5F8F5]"/> )}
      </section>
    ) : null) : <>
      {showCharts && (
        <div id="dashboard-charts" className="space-y-5">

      <section className={`grid gap-4 ${statsCards.length===3?"md:grid-cols-3":"sm:grid-cols-2 xl:grid-cols-4"}`} aria-label="شاخص‌های کلیدی">
        {statsCards.map(card=>{
          const Icon = card.icon;
          const tone = card.tone === "coral"
            ? {icon:"bg-[#FFF0EB] text-[#C45139]",spark:"#F36241",glow:"bg-[#F36241]/[0.045]"}
            : card.tone === "green"
              ? {icon:"bg-[#EAF4ED] text-[#187A4F]",spark:"#187A4F",glow:"bg-[#187A4F]/[0.05]"}
              : {icon:"bg-[#EAF0F0] text-[#315B5D]",spark:"#397C8A",glow:"bg-[#397C8A]/[0.045]"};
          return <article key={card.label} className="group relative isolate min-w-0 overflow-hidden rounded-[24px] border border-[#E0E9E2] bg-white p-4 shadow-[0_8px_24px_rgba(26,54,55,0.035)] transition duration-200 hover:-translate-y-0.5 hover:border-[#BFD6C6] hover:shadow-[0_14px_30px_rgba(26,54,55,0.075)] sm:p-5">
            <div aria-hidden="true" className={`pointer-events-none absolute -left-7 -top-8 h-28 w-28 rounded-full blur-2xl ${tone.glow}`}/>
            <div className="relative flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${tone.icon}`}>
                  <Icon size={20} strokeWidth={1.9} aria-hidden="true"/>
                </span>
                <div className="min-w-0">
                  <h2 className="truncate text-[13px] font-extrabold text-[#334B40]">{card.label}</h2>
                  <p className="mt-1 text-[10px] leading-5 text-[#77867D]">{card.detail}</p>
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-[#F5F8F5] px-2.5 py-1 text-[9px] font-bold text-[#718178]">۶ ماه</span>
            </div>
            <div className="relative mt-3 flex items-end justify-between gap-3">
              <p className="text-[32px] font-black leading-none tabular-nums tracking-tight text-[#1A3637]">{new Intl.NumberFormat("fa-IR").format(card.value)}</p>
              <div className="w-[46%] min-w-[92px] max-w-[150px]">
                <MiniLineSparkline data={card.trend} color={tone.spark} label={`روند شش‌ماهه ${card.label}`} height={46}/>
              </div>
            </div>
          </article>;
        })}
      </section>

      <section className="grid min-w-0 gap-5 xl:grid-cols-[minmax(0,1.35fr)_minmax(340px,.9fr)]" aria-label="تحلیل آماری جلسات و اقدامات">
        <article className="min-w-0 rounded-[26px] border border-[#E0E9E2] bg-white p-4 shadow-[0_8px_28px_rgba(26,54,55,0.04)] sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF4ED] text-[#187A4F]"><Activity size={19} aria-hidden="true"/></span>
              <div className="min-w-0">
                <h2 className="text-sm font-black text-[#1A3637] sm:text-base">روند ماهانه جلسات و اقدامات</h2>
                <p className="mt-1 text-[11px] leading-5 text-[#75837B]">مقایسه چهار شاخص در یک بازه زمانی هماهنگ</p>
              </div>
            </div>
            <span className="rounded-full border border-[#DCE8DF] bg-[#F7FAF7] px-3 py-1.5 text-[10px] font-bold text-[#557264]">شش ماه اخیر</span>
          </div>
          <div className="mt-4 min-w-0 rounded-2xl bg-[#FBFCFA] p-2 sm:p-3">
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
              description="مقایسه تعداد جلسات، درخواست‌های در انتظار بررسی، اقدامات باز و مهلت‌های گذشته در شش ماه اخیر."
              curve="monotone"
              domain="zero"
              height={285}
              dots="auto"
              legend
              animate
            />
          </div>
        </article>

        <div className="grid min-w-0 gap-4">
          <article className="min-w-0 rounded-[26px] border border-[#E0E9E2] bg-white p-4 shadow-[0_8px_28px_rgba(26,54,55,0.04)] sm:p-5">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-black text-[#1A3637]">توزیع وضعیت جلسات</h2>
                <p className="mt-1 text-[11px] leading-5 text-[#75837B]">سهم هر وضعیت از جلسات قابل مشاهده</p>
              </div>
              <span className="shrink-0 rounded-full bg-[#EDF5EF] px-2.5 py-1 text-[10px] font-extrabold tabular-nums text-[#187A4F]">{new Intl.NumberFormat("fa-IR").format(chartMeetings.length)} جلسه</span>
            </div>
            {meetingRingData.length === 0 ? <p className="rounded-xl bg-[#F7FAF7] py-8 text-center text-xs text-[#718078]">داده‌ای برای نمایش وجود ندارد.</p> : meetingRingData.length > 5 ? (
              <BarChart
                data={meetingRingData.map(item=>({label:item.label,count:item.value}))}
                x="label"
                series={[{key:"count",label:"تعداد جلسات",color:"#187A4F"}]}
                colors={meetingRingData.map(item=>item.color || "#187A4F")}
                orientation="horizontal"
                height={Math.max(190,meetingRingData.length*38+48)}
                showValues
                legend={false}
                animate
                title="توزیع وضعیت جلسات"
                description="مقایسه تعداد جلسات در تمام وضعیت‌های ثبت‌شده."
              />
            ) : (
              <div className="grid min-w-0 items-center gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
                <RingChart data={meetingRingData} size={180} strokeWidth={10} ringGap={5} baseInnerRadius={26} hoveredIndex={hoveredMeetingRing} onHoverChange={setHoveredMeetingRing}>
                  {meetingRingData.map((item, index) => <Ring key={item.label} index={index} animate/>)}
                  <RingCenter defaultLabel="کل جلسات"/>
                </RingChart>
                <Legend items={meetingRingData} hoveredIndex={hoveredMeetingRing} onHoverChange={setHoveredMeetingRing} className="gap-1">
                  <LegendItemComponent>
                    <LegendMarker/>
                    <LegendLabel/>
                    <LegendValue showPercentage/>
                    <div className="col-span-full"><LegendProgress/></div>
                  </LegendItemComponent>
                </Legend>
              </div>
            )}
          </article>

          <article className="min-w-0 rounded-[26px] border border-[#E0E9E2] bg-white p-4 shadow-[0_8px_28px_rgba(26,54,55,0.04)] sm:p-5">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-sm font-black text-[#1A3637]">توزیع وضعیت اقدامات</h2>
                <p className="mt-1 text-[11px] leading-5 text-[#75837B]">ترکیب اقدامات و مصوبات قابل پیگیری</p>
              </div>
              <span className="shrink-0 rounded-full bg-[#EDF5EF] px-2.5 py-1 text-[10px] font-extrabold tabular-nums text-[#187A4F]">{new Intl.NumberFormat("fa-IR").format(chartActions.length)} اقدام</span>
            </div>
            {actionRingData.length === 0 ? <p className="rounded-xl bg-[#F7FAF7] py-8 text-center text-xs text-[#718078]">داده‌ای برای نمایش وجود ندارد.</p> : actionRingData.length > 5 ? (
              <BarChart
                data={actionRingData.map(item=>({label:item.label,count:item.value}))}
                x="label"
                series={[{key:"count",label:"تعداد اقدامات",color:"#397C8A"}]}
                colors={actionRingData.map(item=>item.color || "#397C8A")}
                orientation="horizontal"
                height={Math.max(190,actionRingData.length*38+48)}
                showValues
                legend={false}
                animate
                title="توزیع وضعیت اقدامات"
                description="مقایسه تعداد اقدامات در تمام وضعیت‌های ثبت‌شده."
              />
            ) : (
              <div className="grid min-w-0 items-center gap-3 sm:grid-cols-[180px_minmax(0,1fr)]">
                <RingChart data={actionRingData} size={180} strokeWidth={10} ringGap={5} baseInnerRadius={26} hoveredIndex={hoveredActionRing} onHoverChange={setHoveredActionRing}>
                  {actionRingData.map((item, index) => <Ring key={item.label} index={index} animate/>)}
                  <RingCenter defaultLabel="کل اقدامات"/>
                </RingChart>
                <Legend items={actionRingData} hoveredIndex={hoveredActionRing} onHoverChange={setHoveredActionRing} className="gap-1">
                  <LegendItemComponent>
                    <LegendMarker/>
                    <LegendLabel/>
                    <LegendValue showPercentage/>
                    <div className="col-span-full"><LegendProgress/></div>
                  </LegendItemComponent>
                </Legend>
              </div>
            )}
          </article>
        </div>
      </section>

        </div>
      )}

      <section className="grid gap-5 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,.8fr)]">
        <article className="min-w-0 overflow-hidden rounded-[26px] border border-[#E0E9E2] bg-white shadow-[0_8px_28px_rgba(26,54,55,0.04)]">
          <header className="flex items-center justify-between gap-3 border-b border-[#E8EEE9] px-4 py-4 sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EAF4ED] text-[#187A4F]"><CalendarDays size={19} aria-hidden="true"/></span>
              <div className="min-w-0">
                <h2 className="text-sm font-black text-[#1A3637]">جلسات این روز</h2>
                <p className="mt-1 text-[11px] text-[#75837B]">{dateLabel(selectedDate)}</p>
              </div>
            </div>
            <Link href="/dashboard/meetings/list" className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[11px] font-bold text-[#187A4F] transition hover:bg-[#F1F7F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]">
              مشاهده همه <ArrowLeft size={14} aria-hidden="true"/>
            </Link>
          </header>
          {dayMeetingsLoading ? <p className="p-8 text-center text-sm text-[#718078]">در حال دریافت جلسات این روز...</p> : dayMeetingsError ? <p className="p-8 text-center text-sm text-[#B94E39]">{dayMeetingsError}</p> : dayMeetings.length===0 ? <p className="p-8 text-center text-sm text-[#718078]">برای این تاریخ جلسه‌ای ثبت نشده است.</p> : (
            <div className="w-full min-w-0 overflow-hidden">
              <table className="w-full min-w-0 table-fixed border-collapse text-right" aria-label="جلسات روز انتخاب‌شده">
                <colgroup>
                  <col className="w-[15%]"/>
                  <col className="w-[14%]"/>
                  <col className="w-[39%]"/>
                  <col className="w-[16%]"/>
                  <col className="w-[16%]"/>
                </colgroup>
                <thead className="bg-[#F7FAF7]">
                  <tr className="border-b border-[#E5ECE6]">
                    <th scope="col" className="px-1 py-3 text-[9px] font-extrabold text-[#65766B] sm:px-2 sm:text-[11px]">ساعت</th>
                    <th scope="col" className="px-1 py-3 text-[9px] font-extrabold text-[#65766B] sm:px-2 sm:text-[11px]">مکان</th>
                    <th scope="col" className="px-2 py-3 text-[9px] font-extrabold text-[#65766B] sm:px-3 sm:text-[11px]">عنوان جلسه</th>
                    <th scope="col" className="px-1 py-3 text-[9px] font-extrabold text-[#65766B] sm:px-2 sm:text-[11px]">وضعیت</th>
                    <th scope="col" className="px-1 py-3 text-center text-[9px] font-extrabold text-[#65766B] sm:px-2 sm:text-[11px]">عملیات</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#EDF1ED]">
                  {dayMeetings.map(m=><tr key={m.id} className="transition-colors duration-150 hover:bg-[#F9FBF9]">
                    <td className="px-1 py-2.5 text-[10px] font-bold leading-5 tabular-nums text-[#315B48] sm:px-2 sm:text-xs">
                      <div className="flex flex-col items-center gap-0.5">
                        <span>{m.start_time.slice(0,5)}</span>
                        <span className="text-[10px] font-bold text-[#315B48]">{m.end_time.slice(0,5)}</span>
                      </div>
                    </td>
                    <td className="break-words px-1 py-2.5 text-[9px] font-semibold leading-4 text-[#536B5D] sm:px-2 sm:text-[11px]">{m.location?.trim() || "تعیین نشده"}</td>
                    <td className="break-words px-2 py-2.5 text-[10px] font-extrabold leading-5 text-[#263F36] sm:px-3 sm:text-xs"><span className="flex items-center gap-1.5"><span className="line-clamp-2">{m.subject}</span>{dayMeetingConflicts.has(m.id) ? <span className="group/conflict relative inline-flex shrink-0" tabIndex={0} aria-label={`تداخل با ${dayMeetingConflicts.get(m.id)?.join("، ")}`}><span className="inline-flex size-[18px] items-center justify-center rounded-full bg-[#DC2626] text-[12px] font-black leading-none text-white">!</span><span role="tooltip" className="pointer-events-none absolute bottom-full right-0 z-30 mb-2 hidden w-max max-w-64 rounded-lg bg-[#1A3637] px-3 py-2 text-[11px] font-medium leading-5 text-white shadow-xl group-hover/conflict:block group-focus/conflict:block">تداخل زمانی با: {dayMeetingConflicts.get(m.id)?.join("، ")}</span></span> : null}</span></td>
                    <td className="px-1 py-2.5 sm:px-2">
                      <span style={{ color: getMeetingStatusColor(m.status), backgroundColor: `${getMeetingStatusColor(m.status)}14` }} className="inline-flex max-w-full items-center whitespace-normal rounded-full px-1.5 py-1 text-[8px] font-bold leading-4 sm:px-2 sm:text-[10px]">{statusLabels[m.status]||"وضعیت نامشخص"}</span>
                    </td>
                    <td className="px-1 py-2 text-center sm:px-2">
                      <MeetingRowActions meeting={m} onUpdated={refreshDashboard} onDeleted={(id) => { setDayMeetings((items) => items.filter((item) => item.id !== id)); setCalendarRefreshKey((value) => value + 1); }} />
                    </td>
                  </tr>)}
                </tbody>
              </table>
            </div>
          )}
        </article>

        <MonthlyJalaliCalendar selectedDate={selectedDate} onDateChange={setSelectedDate} refreshKey={calendarRefreshKey} />
      </section>

      <section className="grid gap-5" aria-label="اقدامات باز">
        <article className="min-w-0 overflow-hidden rounded-[26px] border border-[#E0E9E2] bg-white shadow-[0_8px_28px_rgba(26,54,55,0.04)]">
          <header className="flex items-center justify-between gap-3 border-b border-[#E8EEE9] px-4 py-4 sm:px-5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#FFF1EC] text-[#C45139]"><ClipboardCheck size={19} aria-hidden="true"/></span>
              <div className="min-w-0">
                <h2 className="text-sm font-black text-[#1A3637]">{role==="followup_expert"?"وظایف من":"اقدامات باز"}</h2>
                <p className="mt-1 text-[11px] text-[#75837B]">اقدامات بر اساس اولویت و مهلت پیگیری</p>
              </div>
            </div>
            <Link href="/dashboard/my-actions" className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-lg px-2 text-[11px] font-bold text-[#187A4F] transition hover:bg-[#F1F7F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]">
              مشاهده همه <ArrowLeft size={14} aria-hidden="true"/>
            </Link>
          </header>
          {actions.length===0 ? <p className="p-8 text-center text-sm text-[#718078]">اقدام بازی برای نمایش وجود ندارد.</p> : (
            <div className="divide-y divide-[#EDF1ED]">
              {actions.map(a=><div key={a.id} className="flex min-w-0 items-center gap-3 px-4 py-4 sm:px-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F3F7F3] text-[#567665]"><ClipboardList size={17} aria-hidden="true"/></div>
                <div className="min-w-0 flex-1">
                  <p className="line-clamp-2 text-xs font-extrabold leading-6 text-[#263F36]">{a.title}</p>
                  <p className="mt-1 text-[10px] leading-5 text-[#7A8980]">{a.due_at?new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeZone:"Asia/Tehran"}).format(new Date(a.due_at)):"بدون مهلت"} · {statusLabels[a.status]||"وضعیت نامشخص"}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1.5 text-[10px] font-bold ${a.priority==="urgent"?"bg-[#FFF0EB] text-[#B7472E]":a.priority==="high"?"bg-[#FFF6E7] text-[#94651C]":"bg-[#EDF5EF] text-[#557264]"}`}>{priorityLabels[a.priority]||"نامشخص"}</span>
              </div>)}
            </div>
          )}
        </article>
      </section>

    </>}
  </div>;
}