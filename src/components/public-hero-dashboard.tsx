"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useAlertMessages } from "@/components/system-alerts";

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

export default function PublicHeroDashboard() {
  const [stats, setStats] = useState<OverviewStats | null>(null);
  const [loading, setLoading] = useState(true);
  const { error, setError } = useAlertMessages();

  const refresh = useCallback(async () => {
    const { data, error: requestError } = await createClient().rpc("get_public_meeting_overview");
    if (requestError || !data || typeof data !== "object") {
      setError("دریافت آمار زنده صفحه اصلی ممکن نشد.");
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

  const metric = (value: number | undefined) => loading ? "…" : value === undefined ? "—" : number.format(value);

  return (
    <div className="relative mx-auto w-full max-w-lg">
      <div className="absolute -inset-5 rotate-3 rounded-[2.5rem] border border-[#DCE8DF] bg-[#F0F6F1]" />
      <div className="relative rounded-[2rem] border border-[#D8E5DC] bg-white p-6 shadow-xl shadow-[#1A3537]/[0.07] sm:p-8">
        <div className="flex items-center justify-between border-b border-[#1A3537]/10 pb-5">
          <div>
            <p className="text-xs text-[#818169]">نمای کلی</p>
            <h2 className="mt-1 text-lg font-black">مدیریت جلسات</h2>
          </div>
          <span className={`rounded-lg border px-3 py-2 text-xs font-bold ${error ? "border-red-100 bg-red-50 text-red-700" : "border-[#DCE8DF] bg-[#F0F6F1] text-[#17794F]"}`}>
            {error ? "عدم دسترسی به آمار" : loading ? "در حال دریافت" : "آمار زنده"}
          </span>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3">
          <div className="rounded-2xl border border-[#E0EADF] bg-[#F2F7F3] p-4">
            <p className="text-xs leading-6 text-[#818169]">جلسات برنامه‌ریزی‌شده</p>
            <p className="mt-3 text-3xl font-black tabular-nums text-[#1A3537]">{metric(stats?.scheduledMeetings)}</p>
          </div>
          <div className="rounded-2xl border border-[#F4DCD4] bg-[#FFF3EF] p-4">
            <p className="text-xs leading-6 text-[#A65A46]">اقدامات در حال پیگیری</p>
            <p className="mt-3 text-3xl font-black tabular-nums text-[#1A3537]">{metric(stats?.openActions)}</p>
          </div>
        </div>

        <div className="mt-5 rounded-2xl border border-dashed border-[#C9D9CF] bg-white p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-bold">گردش‌کار جلسه</span>
            <span className="text-xs text-[#818169]">از درخواست تا اجرا</span>
          </div>
          <div className="mt-5 flex items-center justify-between gap-1 text-center text-[10px] font-bold text-[#17794F] sm:text-xs">
            {["درخواست", "بررسی", "برنامه‌ریزی", "پیگیری"].map((item, index) => (
              <div key={item} className="flex flex-1 flex-col items-center gap-2">
                <span className={`flex h-8 w-8 items-center justify-center rounded-full ${index === 3 ? "bg-[#F36241] text-white shadow-sm" : "border border-[#DCE8DF] bg-[#F0F6F1] text-[#17794F]"}`}>
                  {index + 1}
                </span>
                <span>{item}</span>
              </div>
            ))}
          </div>
        </div>
        <p className="mt-4 text-center text-[11px] text-[#818169]">
          آمار تجمیعی سامانه · به‌روزرسانی خودکار
        </p>
      </div>
    </div>
  );
}
