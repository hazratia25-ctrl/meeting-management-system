"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type NotificationRow = { id: string; title: string; body: string; category: string; created_at: string; read_at: string | null };
type Filter = "all" | "unread";

const dateLabel = (value: string) => new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran",
}).format(new Date(value));

const categoryLabel: Record<string, string> = {
  meeting_created: "جلسات",
  meeting_status: "وضعیت جلسه",
  action_assigned: "اقدامات",
  action_updated: "اقدامات",
  system_test: "آزمایشی",
  daily_meeting_digest: "گزارش روزانه",
};

function NoticeIcon({ category }: { category: string }) {
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (category.startsWith("meeting")) return <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" {...common}><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18M8 14h3"/></svg>;
  if (category.startsWith("action")) return <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" {...common}><path d="m9 12 2 2 4-4"/><path d="M5 4h14v16H5z"/></svg>;
  return <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" {...common}><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>;
}

export default function NotificationsPage() {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [markingAll, setMarkingAll] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  const [userId, setUserId] = useState("");

  const unreadCount = useMemo(() => items.filter(item => !item.read_at).length, [items]);
  const visibleItems = useMemo(() => filter === "unread" ? items.filter(item => !item.read_at) : items, [items, filter]);

  const loadNotifications = useCallback(async (uid: string) => {
    const { data, error } = await supabase.from("notifications")
      .select("id,title,body,category,created_at,read_at")
      .eq("user_id", uid)
      .order("created_at", { ascending: false })
      .limit(100);
    if (!error) setItems((data || []) as NotificationRow[]);
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    let alive = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }
      if (!alive) return;
      setUserId(user.id);
      await loadNotifications(user.id);
      if (!alive) return;
      channel = supabase.channel("user-notifications-" + user.id)
        .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: "user_id=eq." + user.id }, payload => {
          if (payload.eventType === "INSERT") {
            const incoming = payload.new as NotificationRow;
            setItems(current => current.some(item => item.id === incoming.id) ? current : [incoming, ...current].slice(0, 100));
          } else if (payload.eventType === "UPDATE") {
            const updated = payload.new as NotificationRow;
            setItems(current => current.map(item => item.id === updated.id ? { ...item, ...updated } : item));
          }
          window.dispatchEvent(new Event("unread-indicators-refresh"));
        })
        .subscribe();
    })();
    return () => { alive = false; if (channel) void supabase.removeChannel(channel); };
  }, [router, supabase, loadNotifications]);

  async function markRead(id: string) {
    if (busyId) return;
    setBusyId(id);
    const readAt = new Date().toISOString();
    const { error } = await supabase.from("notifications").update({ read_at: readAt }).eq("id", id).eq("user_id", userId).is("read_at", null);
    if (!error) {
      setItems(current => current.map(item => item.id === id ? { ...item, read_at: readAt } : item));
      window.dispatchEvent(new Event("unread-indicators-refresh"));
    }
    setBusyId("");
  }

  async function markAllRead() {
    if (!unreadCount || markingAll) return;
    setMarkingAll(true);
    const readAt = new Date().toISOString();
    const { error } = await supabase.from("notifications").update({ read_at: readAt }).eq("user_id", userId).is("read_at", null);
    if (!error) {
      setItems(current => current.map(item => item.read_at ? item : { ...item, read_at: readAt }));
      window.dispatchEvent(new Event("unread-indicators-refresh"));
    }
    setMarkingAll(false);
  }

  return (
    <main className="min-h-screen bg-[#FAFBF9] px-4 py-6 sm:px-6 sm:py-8">
      <div className="mx-auto max-w-5xl">
        <button type="button" onClick={() => router.push("/dashboard")} className="mb-5 rounded-lg px-2 py-1.5 text-xs font-bold text-[#17794F] transition hover:bg-[#EDEFE2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#17794F]">← بازگشت به داشبورد</button>
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div><p className="text-xs font-bold text-[#17794F]">مرکز پیام‌های سامانه</p><h1 className="mt-1 text-2xl font-black tracking-tight text-[#1A3637] sm:text-3xl">اعلان‌های من</h1><p className="mt-2 text-sm leading-7 text-[#6B7280]">رویدادها و تغییرات مرتبط با جلسات و اقدامات خود را دنبال کنید.</p></div>
          <div className="flex items-center gap-3 rounded-2xl border border-[#1A3637]/10 bg-white px-4 py-3 shadow-sm"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#EDEFE2] text-[#17794F]"><svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg></span><div><p className="text-[11px] text-[#6B7280]">اعلان خوانده‌نشده</p><p className="text-xl font-black tabular-nums text-[#1A3637]">{unreadCount}</p></div></div>
        </div>

        <section className="mt-7 overflow-hidden rounded-3xl border border-[#1A3637]/10 bg-white shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1A3637]/10 px-4 py-4 sm:px-6">
            <div className="flex items-center gap-2" role="tablist" aria-label="فیلتر اعلان‌ها">
              <button type="button" role="tab" aria-selected={filter === "all"} onClick={() => setFilter("all")} className={`min-h-10 rounded-xl px-4 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#17794F] ${filter === "all" ? "bg-[#1A3637] text-white" : "bg-[#F3F5F1] text-[#53615A] hover:bg-[#EDEFE2]"}`}>همه اعلان‌ها <span className="mr-1 opacity-70">{items.length}</span></button>
              <button type="button" role="tab" aria-selected={filter === "unread"} onClick={() => setFilter("unread")} className={`min-h-10 rounded-xl px-4 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#17794F] ${filter === "unread" ? "bg-[#1A3637] text-white" : "bg-[#F3F5F1] text-[#53615A] hover:bg-[#EDEFE2]"}`}>خوانده‌نشده <span className="mr-1 opacity-70">{unreadCount}</span></button>
            </div>
            <button type="button" onClick={() => void markAllRead()} disabled={!unreadCount || markingAll} className="min-h-10 rounded-xl border border-[#17794F]/20 px-4 text-xs font-bold text-[#17794F] transition hover:bg-[#F1F8F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#17794F] disabled:cursor-not-allowed disabled:opacity-40">{markingAll ? "در حال به‌روزرسانی…" : "خواندن همه اعلان‌ها"}</button>
          </div>

          {loading ? <div className="space-y-3 p-5 sm:p-6"><div className="h-20 animate-pulse rounded-2xl bg-[#F1F3EF]"/><div className="h-20 animate-pulse rounded-2xl bg-[#F1F3EF]"/><div className="h-20 animate-pulse rounded-2xl bg-[#F1F3EF]"/></div>
          : visibleItems.length === 0 ? <div className="px-6 py-16 text-center"><span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EDEFE2] text-[#17794F]"><svg viewBox="0 0 24 24" aria-hidden="true" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg></span><h2 className="mt-4 text-sm font-black text-[#1A3637]">{filter === "unread" ? "اعلان خوانده‌نشده‌ای ندارید" : "هنوز اعلانی ثبت نشده است"}</h2><p className="mt-2 text-xs leading-6 text-[#6B7280]">{filter === "unread" ? "همه اعلان‌های شما بررسی شده‌اند." : "با ثبت رویدادهای جدید، اعلان‌ها در این قسمت نمایش داده می‌شوند."}</p></div>
          : <div className="divide-y divide-[#1A3637]/[0.07]">
            {visibleItems.map(item => {
              const unread = !item.read_at;
              return <article key={item.id} className={`relative px-4 py-5 transition-colors sm:px-6 ${unread ? "bg-[#F7FAF6]" : "bg-white"}`}>
                {unread && <span aria-hidden="true" className="absolute inset-y-4 right-0 w-1 rounded-l-full bg-[#F26240]"/>}
                <div className="flex items-start gap-3 sm:gap-4">
                  <span className={`mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${unread ? "bg-[#E6F1E8] text-[#17794F]" : "bg-[#F1F3EF] text-[#6B7280]"}`}><NoticeIcon category={item.category}/></span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><h2 className={`text-sm leading-6 ${unread ? "font-black text-[#1A3637]" : "font-bold text-[#354A43]"}`}>{item.title}</h2>{unread && <span className="rounded-full bg-[#FFF0E9] px-2.5 py-1 text-[10px] font-bold text-[#C34D32]">جدید</span>}<span className="rounded-full bg-[#F2F4F0] px-2.5 py-1 text-[10px] text-[#69756D]">{categoryLabel[item.category] || "عمومی"}</span></div>
                    <p className="mt-2 whitespace-pre-wrap break-words text-sm leading-7 text-[#5F6B64]">{item.body}</p>
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3"><time className="text-[11px] text-[#7A877E]">{dateLabel(item.created_at)}</time>{unread && <button type="button" disabled={busyId === item.id} onClick={() => void markRead(item.id)} className="min-h-9 rounded-lg px-3 text-xs font-bold text-[#17794F] transition hover:bg-[#E8F3EC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#17794F] disabled:opacity-50">{busyId === item.id ? "در حال ثبت…" : "علامت‌گذاری به‌عنوان خوانده‌شده"}</button>}</div>
                  </div>
                </div>
              </article>;
            })}
          </div>}
        </section>
        <p className="mt-4 text-center text-[11px] text-[#8A948D]">اعلان‌های جدید به‌صورت بلادرنگ در این صفحه به‌روزرسانی می‌شوند.</p>
      </div>
    </main>
  );
}
