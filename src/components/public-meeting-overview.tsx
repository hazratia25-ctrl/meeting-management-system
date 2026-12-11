"use client";

import { useAlertMessages } from "@/components/system-alerts";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type OverviewStats = {
  totalMeetings: number;
  pendingMeetings: number;
  scheduledMeetings: number;
  ongoingMeetings: number;
  completedMeetings: number;
  openActions: number;
  completedActions: number;
  overdueActions: number;
};

const number = new Intl.NumberFormat("fa-IR");

function StatCard({ label, value, note, accent = "green" }: { label: string; value: number | null; note: string; accent?: "green" | "coral" | "ink" }) {
  const tone = accent === "coral" ? "bg-[#F36241]" : accent === "ink" ? "bg-[#1A3537]" : "bg-[#17794F]";
  return (
    <article className="rounded-2xl border border-[#DCE8DF] bg-white p-4 shadow-sm transition-shadow hover:shadow-md sm:p-5">
      <span className={`mb-4 block h-1 w-10 rounded-full ${tone}`} />
      <p className="text-xs font-semibold text-[#68756D]">{label}</p>
      <p className="mt-2 text-3xl font-black tabular-nums text-[#1A3537]">{value === null ? "—" : number.format(value)}</p>
      <p className="mt-1 text-[11px] text-[#818169]">{note}</p>
    </article>
  );
}

export default function PublicMeetingOverview() {
  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [hasError, setHasError] = useState(false);
  const { setError } = useAlertMessages();

  const refresh = useCallback(async () => {
    const { data, error: requestError } = await createClient().rpc("get_public_meeting_overview");
    if (requestError || !data || typeof data !== "object") {
      setHasError(true);
      setError("دریافت آمار زنده سامانه ممکن نشد. برای جلوگیری از نمایش اعداد ساختگی، آمار در دسترس نیست.");
      setLoading(false);
      return;
    }
    const value = data as Partial<OverviewStats>;
    setStats({
      totalMeetings: Number(value.totalMeetings ?? 0),
      pendingMeetings: Number(value.pendingMeetings ?? 0),
      scheduledMeetings: Number(value.scheduledMeetings ?? 0),
      ongoingMeetings: Number(value.ongoingMeetings ?? 0),
      completedMeetings: Number(value.completedMeetings ?? 0),
      openActions: Number(value.openActions ?? 0),
      completedActions: Number(value.completedActions ?? 0),
      overdueActions: Number(value.overdueActions ?? 0),
    });
    setHasError(false);
    setError("");
    setLoading(false);
  }, [setError]);

  useEffect(() => {
    void refresh();
    const intervalId = window.setInterval(() => { void refresh(); }, 60_000);
    const onFocus = () => { void refresh(); };
    window.addEventListener("focus", onFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  const stages = [
    { label: "در انتظار بررسی", value: stats?.pendingMeetings ?? 0, color: "#F36241" },
    { label: "برنامه‌ریزی‌شده", value: stats?.scheduledMeetings ?? 0, color: "#17794F" },
    { label: "در حال برگزاری", value: stats?.ongoingMeetings ?? 0, color: "#1A3537" },
    { label: "برگزارشده", value: stats?.completedMeetings ?? 0, color: "#818169" },
  ];
  const maxStage = Math.max(1, ...stages.map((stage) => stage.value));

  return (
    <section className="bg-white px-6 py-16 lg:px-10">
      <div className="mx-auto max-w-7xl">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm font-bold text-[#17794F]">تصویر زنده سامانه</p>
            <h2 className="mt-2 text-2xl font-black sm:text-3xl">نمای کلی مدیریت جلسات</h2>
            <p className="mt-3 max-w-2xl text-sm leading-8 text-[#6B7280]">نمایی از وضعیت واقعی جلسات و اقدامات ثبت‌شده؛ آمار هر دقیقه و هنگام بازگشت به صفحه به‌روزرسانی می‌شود.</p>
          </div>
          <div className={`flex items-center gap-2 rounded-full border px-3 py-2 text-xs font-bold ${hasError ? "border-red-200 bg-red-50 text-red-700" : "border-[#17794F]/15 bg-white text-[#17794F]"}`}>
            <span className={`h-2 w-2 rounded-full ${hasError ? "bg-red-500" : "bg-[#17794F]"}`}/>
            {hasError ? "اتصال آمار برقرار نیست" : loading ? "در حال دریافت آمار" : "متصل به داده‌های سامانه"}
          </div>
        </div>

        <div className="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          <StatCard label="کل جلسات ثبت‌شده" value={stats?.totalMeetings ?? null} note="تمام جلسات سامانه" accent="ink"/>
          <StatCard label="نیازمند بررسی" value={stats?.pendingMeetings ?? null} note="درخواست‌های منتظر تصمیم" accent="coral"/>
          <StatCard label="برنامه‌ریزی‌شده" value={stats?.scheduledMeetings ?? null} note="جلسات تأییدشده"/>
          <StatCard label="اقدامات باز" value={stats?.openActions ?? null} note="اقدامات تکمیل‌نشده"/>
          <StatCard label="اقدامات دارای تأخیر" value={stats?.overdueActions ?? null} note="مهلت‌های سپری‌شده" accent="coral"/>
        </div>

        <div className="mt-5 grid gap-5 lg:grid-cols-[1.1fr_.9fr]">
          <article className="rounded-3xl border border-[#DCE8DF] bg-white p-5 shadow-sm sm:p-7">
            <div className="flex items-center justify-between gap-3"><div><h3 className="font-black">گردش‌کار واقعی جلسات</h3><p className="mt-1 text-xs text-[#818169]">تعداد جلسات در هر مرحله</p></div><span className="text-[11px] text-[#818169]">به‌روزرسانی خودکار</span></div>
            <div className="mt-6 space-y-5">
              {stages.map((stage) => (
                <div key={stage.label}>
                  <div className="mb-2 flex items-center justify-between gap-3 text-xs"><span className="font-bold text-[#1A3537]">{stage.label}</span><b className="tabular-nums text-[#68756D]">{stats === null ? "—" : number.format(stage.value)}</b></div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-[#EEF4EF]"><div className="h-full rounded-full transition-all duration-500" style={{ width: stats === null ? "0%" : `${(stage.value / maxStage) * 100}%`, backgroundColor: stage.color }}/></div>
                </div>
              ))}
            </div>
          </article>
          <article className="rounded-3xl border border-[#DCE8DF] bg-white p-5 shadow-sm sm:p-7">
            <h3 className="font-black">وضعیت اقدامات و مصوبات</h3>
            <p className="mt-1 text-xs text-[#818169]">آمار تجمیعی بدون نمایش اطلاعات محرمانه یا مشخصات افراد</p>
            <div className="mt-6 grid grid-cols-2 gap-3">
              <div className="rounded-2xl border border-[#E0EADF] bg-[#F4F8F5] p-4"><p className="text-xs text-[#68756D]">در حال پیگیری</p><p className="mt-2 text-2xl font-black tabular-nums">{stats === null ? "—" : number.format(stats.openActions)}</p></div>
              <div className="rounded-2xl border border-[#F4DED7] bg-[#FFF4F0] p-4"><p className="text-xs text-[#B7472E]">دارای تأخیر</p><p className="mt-2 text-2xl font-black tabular-nums">{stats === null ? "—" : number.format(stats.overdueActions)}</p></div>
              <div className="rounded-2xl border border-[#E0EADF] bg-[#F4F8F5] p-4"><p className="text-xs text-[#68756D]">تکمیل‌شده</p><p className="mt-2 text-2xl font-black tabular-nums">{stats === null ? "—" : number.format(stats.completedActions)}</p></div>
              <div className="rounded-2xl border border-[#E0EADF] bg-[#F4F8F5] p-4"><p className="text-xs text-[#68756D]">جلسات برگزارشده</p><p className="mt-2 text-2xl font-black tabular-nums">{stats === null ? "—" : number.format(stats.completedMeetings)}</p></div>
            </div>
            
            <p className="mt-4 text-[10px] leading-5 text-[#818169]">برای حفظ محرمانگی، فقط تعدادهای تجمیعی نمایش داده می‌شوند و عنوان جلسات، مهمانان، شرح اقدامات و اطلاعات کاربران در صفحه عمومی قابل مشاهده نیست.</p>
          </article>
        </div>
      </div>
    </section>
  );
}
