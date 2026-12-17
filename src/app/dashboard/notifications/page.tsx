"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Trash2 } from "lucide-react";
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
  const [page, setPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [unreadCount, setUnreadCount] = useState(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const pageSize = 10;
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const visibleItems = items;

  const loadNotifications = useCallback(async (uid: string, currentPage = page, currentFilter = filter) => {
    let query = supabase.from("notifications").select("id,title,body,category,created_at,read_at", { count: "exact" }).eq("user_id", uid);
    if (currentFilter === "unread") query = query.is("read_at", null);
    const [{ data, error, count }, unreadResult] = await Promise.all([
      query.order("created_at", { ascending: false }).range((currentPage - 1) * pageSize, currentPage * pageSize - 1),
      supabase.from("notifications").select("id", { count: "exact", head: true }).eq("user_id", uid).is("read_at", null),
    ]);
    if (!error) { setItems((data || []) as NotificationRow[]); setTotalCount(count || 0); }
    if (!unreadResult.error) setUnreadCount(unreadResult.count || 0);
    setSelectedIds([]);
    setLoading(false);
  }, [supabase, page, filter]);

  useEffect(() => {
    let alive = true;
    let channel: ReturnType<typeof supabase.channel> | undefined;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }
      if (!alive) return;
      setUserId(user.id);
      await loadNotifications(user.id, page, filter);
      if (!alive) return;
      channel = supabase.channel("user-notifications-" + user.id)
        .on("postgres_changes", { event: "*", schema: "public", table: "notifications", filter: "user_id=eq." + user.id }, payload => {
          if (payload.eventType === "INSERT" || payload.eventType === "DELETE") {
            void loadNotifications(user.id, page, filter);
          } else if (payload.eventType === "UPDATE") {
            const updated = payload.new as NotificationRow;
            setItems(current => current.map(item => item.id === updated.id ? { ...item, ...updated } : item));
            void loadNotifications(user.id, page, filter);
          }
          window.dispatchEvent(new Event("unread-indicators-refresh"));
        })
        .subscribe();
    })();
    return () => { alive = false; if (channel) void supabase.removeChannel(channel); };
  }, [router, supabase, loadNotifications, page, filter]);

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
      setUnreadCount(0);
      window.dispatchEvent(new Event("unread-indicators-refresh"));
    }
    setMarkingAll(false);
  }

  const toggleSelected = (id: string) => setSelectedIds(current => current.includes(id) ? current.filter(value => value !== id) : [...current, id]);
  const togglePageSelection = () => setSelectedIds(selectedIds.length === visibleItems.length ? [] : visibleItems.map(item => item.id));

  function deleteSelected() {
    if (!selectedIds.length || deleting) return;
    setDeleteConfirmOpen(true);
  }

  async function confirmDeleteSelected() {
    if (!selectedIds.length || deleting) return;
    setDeleting(true);
    const { error } = await supabase.from("notifications").delete().eq("user_id", userId).in("id", selectedIds);
    if (!error) {
      const remaining = totalCount - selectedIds.length;
      const nextPage = items.length === selectedIds.length && page > 1 ? page - 1 : page;
      setPage(nextPage);
      await loadNotifications(userId, nextPage, filter);
      setTotalCount(Math.max(0, remaining));
      window.dispatchEvent(new Event("unread-indicators-refresh"));
      setDeleteConfirmOpen(false);
    } else {
      window.alert("حذف اعلان‌ها انجام نشد. لطفاً دوباره تلاش کنید.");
    }
    setDeleting(false);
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
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" onClick={() => void markAllRead()} disabled={!unreadCount || markingAll} className="min-h-10 rounded-xl border border-[#17794F]/20 px-4 text-xs font-bold text-[#17794F] transition hover:bg-[#F1F8F2] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#17794F] disabled:cursor-not-allowed disabled:opacity-40">{markingAll ? "در حال به‌روزرسانی…" : "خواندن همه اعلان‌ها"}</button>
            </div>
          </div>

          {!loading && visibleItems.length > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#1A3637]/10 bg-[#FBFCFA] px-4 py-3 sm:px-6"><label className="flex min-h-11 cursor-pointer items-center gap-2 text-xs font-bold text-[#354A43]"><input type="checkbox" checked={visibleItems.length > 0 && selectedIds.length === visibleItems.length} onChange={togglePageSelection} className="h-4 w-4 accent-[#17794F]" />انتخاب همه این صفحه <span className="text-[#8A948D]">({visibleItems.length} مورد)</span></label><div className="flex items-center gap-3"><span className="text-xs text-[#6B7280]">{selectedIds.length} انتخاب‌شده</span><button type="button" onClick={() => void deleteSelected()} disabled={!selectedIds.length || deleting} className="min-h-10 rounded-xl bg-[#FCECE8] px-4 text-xs font-bold text-[#B84432] transition hover:bg-[#F8DCD5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C34D32] disabled:cursor-not-allowed disabled:opacity-40">{deleting ? "در حال حذف…" : "حذف موارد انتخاب‌شده"}</button></div></div>}
          {loading ? <div className="space-y-3 p-5 sm:p-6"><div className="h-20 animate-pulse rounded-2xl bg-[#F1F3EF]"/><div className="h-20 animate-pulse rounded-2xl bg-[#F1F3EF]"/><div className="h-20 animate-pulse rounded-2xl bg-[#F1F3EF]"/></div>
          : visibleItems.length === 0 ? <div className="px-6 py-16 text-center"><span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EDEFE2] text-[#17794F]"><svg viewBox="0 0 24 24" aria-hidden="true" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg></span><h2 className="mt-4 text-sm font-black text-[#1A3637]">{filter === "unread" ? "اعلان خوانده‌نشده‌ای ندارید" : "هنوز اعلانی ثبت نشده است"}</h2><p className="mt-2 text-xs leading-6 text-[#6B7280]">{filter === "unread" ? "همه اعلان‌های شما بررسی شده‌اند." : "با ثبت رویدادهای جدید، اعلان‌ها در این قسمت نمایش داده می‌شوند."}</p></div>
          : <div className="divide-y divide-[#1A3637]/[0.07]">
            {visibleItems.map(item => {
              const unread = !item.read_at;
              return <article key={item.id} className={`relative px-4 py-5 transition-colors sm:px-6 ${unread ? "bg-[#F7FAF6]" : "bg-white"}`}>
                {unread && <span aria-hidden="true" className="absolute inset-y-4 right-0 w-1 rounded-l-full bg-[#F26240]"/>}
                <div className="flex items-start gap-3 sm:gap-4">
                  <label className="mt-2 flex min-h-8 shrink-0 cursor-pointer items-center"><input type="checkbox" aria-label={`انتخاب اعلان ${item.title}`} checked={selectedIds.includes(item.id)} onChange={() => toggleSelected(item.id)} className="h-4 w-4 accent-[#17794F]" /></label>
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
          {!loading && totalCount > 0 && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#1A3637]/10 bg-[#FBFCFA] px-4 py-4 sm:px-6"><p className="text-xs text-[#6B7280]">نمایش {(page - 1) * pageSize + 1} تا {Math.min(page * pageSize, totalCount)} از {totalCount} اعلان</p><nav className="flex items-center gap-2" aria-label="صفحه‌بندی اعلان‌ها"><button type="button" onClick={() => setPage(current => Math.max(1, current - 1))} disabled={page <= 1} className="min-h-10 rounded-xl border border-[#1A3637]/10 px-3 text-xs font-bold text-[#354A43] hover:bg-[#EDEFE2] disabled:opacity-40">قبلی</button><span className="min-w-20 text-center text-xs font-bold tabular-nums text-[#1A3637]">صفحه {page} از {totalPages}</span><button type="button" onClick={() => setPage(current => Math.min(totalPages, current + 1))} disabled={page >= totalPages} className="min-h-10 rounded-xl border border-[#1A3637]/10 px-3 text-xs font-bold text-[#354A43] hover:bg-[#EDEFE2] disabled:opacity-40">بعدی</button></nav></div>}
        </section>
        <p className="mt-4 text-center text-[11px] text-[#8A948D]">اعلان‌های جدید به‌صورت بلادرنگ در این صفحه به‌روزرسانی می‌شوند.</p>
      </div>

      {deleteConfirmOpen && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center bg-[#102526]/60 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => {
          if (event.target === event.currentTarget && !deleting) setDeleteConfirmOpen(false);
        }}>
          <section role="alertdialog" aria-modal="true" aria-labelledby="notifications-delete-title" aria-describedby="notifications-delete-description" dir="rtl" className="w-full max-w-sm rounded-3xl border border-[#1A3637]/10 bg-white p-6 text-center shadow-2xl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF1EC] text-[#C34D32]">
              <AlertTriangle size={25} strokeWidth={2.2} />
            </div>
            <h2 id="notifications-delete-title" className="mt-4 text-base font-black text-[#1A3637]">تأیید حذف اعلان‌ها</h2>
            <p id="notifications-delete-description" className="mt-2 text-sm leading-7 text-[#6B7280]">
              آیا از حذف <strong className="font-black text-[#1A3637]">{selectedIds.length.toLocaleString("fa-IR")} اعلان انتخاب‌شده</strong> اطمینان دارید؟
              <span className="mt-1 block text-xs font-semibold text-[#B84432]">این عملیات قابل بازگشت نیست.</span>
            </p>
            <div className="mt-6 flex gap-3">
              <button type="button" disabled={deleting} onClick={() => setDeleteConfirmOpen(false)} className="flex-1 rounded-xl border border-[#1A3637]/15 px-4 py-3 text-xs font-bold text-[#1A3637] transition hover:bg-[#F5F7F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#17794F] disabled:opacity-50">انصراف</button>
              <button type="button" disabled={deleting} onClick={() => void confirmDeleteSelected()} className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-[#C34D32] px-4 py-3 text-xs font-bold text-white transition hover:bg-[#A83D27] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C34D32] disabled:cursor-not-allowed disabled:opacity-60">
                <Trash2 size={15} />{deleting ? "در حال حذف…" : "بله، حذف شود"}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
