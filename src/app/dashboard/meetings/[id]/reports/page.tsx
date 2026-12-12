"use client";

import { useAlertMessages } from "@/components/system-alerts";

import { useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useRealtimeRefresh } from "@/hooks/use-realtime-refresh";

const LIVE_TABLES = ["actions", "action_reports"] as const;

type ActionRow = { id: string; title: string };
type ReportRow = {
  id: string;
  action_id: string;
  report_text: string;
  progress_percent: number;
  review_status: string;
  submitted_by: string;
  created_at: string;
};
const reviewLabels: Record<string, string> = {
  pending: "در انتظار بررسی",
  approved: "تأییدشده",
  returned: "برگشت برای اصلاح",
  rejected: "ردشده",
  submitted_for_review: "در انتظار بررسی نهایی",
};

export default function MeetingReportsPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [actions, setActions] = useState<ActionRow[]>([]);
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const { setError } = useAlertMessages();

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/login"); return; }

    const { data: actionData, error: actionError } = await supabase
      .from("actions")
      .select("id,title")
      .eq("meeting_id", params.id);

    if (actionError) {
      setError("دریافت اقدامات جلسه ممکن نشد؛ سطح دسترسی حساب را بررسی کنید.");
      setLoading(false);
      return;
    }

    const actionRows = (actionData || []) as ActionRow[];
    setActions(actionRows);
    if (actionRows.length) {
      const { data: reportData, error: reportError } = await supabase
        .from("action_reports")
        .select("id,action_id,report_text,progress_percent,review_status,submitted_by,created_at")
        .in("action_id", actionRows.map((item) => item.id))
        .order("created_at", { ascending: false });

      if (reportError) {
        setError("دریافت گزارش‌های پیشرفت ممکن نشد؛ سطح دسترسی حساب را بررسی کنید.");
      } else {
        setReports((reportData || []) as ReportRow[]);
      }
    } else {
      setReports([]);
    }
    setLoading(false);
  }, [params.id, router, setError]);

  useEffect(() => { void load(); }, [load]);
  useRealtimeRefresh(LIVE_TABLES, load);

    const dateLabel = (value: string) => new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    dateStyle: "full", timeStyle: "short", timeZone: "Asia/Tehran",
  }).format(new Date(value));

  const titleFor = (actionId: string) => actions.find((item) => item.id === actionId)?.title || "اقدام مرتبط";

  return (
    <main className="min-h-screen px-5 py-8 sm:px-8">
      <div className="mx-auto max-w-4xl">
        <button onClick={() => router.push(`/dashboard/meetings/${params.id}`)} className="text-sm font-bold text-[#17794F]">
          ← بازگشت به جزئیات جلسه
        </button>
        <h1 className="mt-5 text-2xl font-black text-[#1A3537]">سوابق گزارش‌های پیشرفت</h1>
        <p className="mt-2 text-sm leading-7 text-[#818169]">گزارش‌های ثبت‌شده برای اقدامات این جلسه، به ترتیب زمان ثبت.</p>

        {loading ? (
          <p className="py-16 text-center text-sm text-[#818169]">در حال دریافت سوابق…</p>
        ) : reports.length === 0 ? (
          <div className="mt-6 rounded-2xl border border-dashed border-[#1A3537]/20 p-10 text-center text-sm text-[#818169]">
            {actions.length ? "برای اقدامات این جلسه هنوز گزارشی ثبت نشده است." : "هنوز اقدامی برای این جلسه تعریف نشده است."}
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {reports.map((report) => (
              <article key={report.id} className="rounded-2xl border border-[#1A3537]/10 bg-white p-5 sm:p-6">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="font-black text-[#1A3537]">{titleFor(report.action_id)}</h2>
                    <p className="mt-1 text-xs text-[#818169]">{dateLabel(report.created_at)}</p>
                  </div>
                  <span className="rounded-full bg-[#EEEFE3] px-3 py-1.5 text-xs font-bold text-[#17794F]">
                    {reviewLabels[report.review_status] || "وضعیت نامشخص"}
                  </span>
                </div>
                <p className="mt-4 whitespace-pre-wrap text-sm leading-8 text-[#6B7280]">{report.report_text}</p>
                <div className="mt-4 flex items-center justify-between gap-3 border-t border-[#1A3537]/10 pt-4 text-xs text-[#818169]">
                  <span>درصد پیشرفت اعلام‌شده</span>
                  <strong className="text-sm text-[#17794F]">{new Intl.NumberFormat("fa-IR-u-ca-persian").format(report.progress_percent)}٪</strong>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-[#EEEFE3]">
                  <div className="h-full rounded-full bg-[#17794F]" style={{ width: `${Math.max(0, Math.min(100, report.progress_percent))}%` }} />
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
