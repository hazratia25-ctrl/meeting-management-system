"use client";

import { useAlertMessages } from "@/components/system-alerts";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useRealtimeRefresh } from "@/hooks/use-realtime-refresh";
import { ArrowRight, Users, UserCheck, Clock3, ShieldCheck, RefreshCw, CheckCircle2, XCircle, UserRound, CalendarClock, History, Search, ClipboardList } from "lucide-react";

const LIVE_TABLES = ["user_requests", "user_roles", "profiles"] as const;

type RequestRow = {
  id: string;
  user_id: string;
  status: string;
  requested_at: string;
  assigned_role: string | null;
  decision_reason: string | null;
};
type ProfileRow = { id: string; username: string; full_name: string; created_at: string };
type RequestView = RequestRow & { profile?: ProfileRow };

const roleLabels: Record<string, string> = {
  responsible_expert: "کارشناس مسئول",
  followup_expert: "کارشناس پیگیری",
};
const statusLabels: Record<string, string> = { pending: "در انتظار بررسی", approved: "تأییدشده", rejected: "ردشده" };

export default function DirectorDashboardPage() {
  const router = useRouter();
  const [requests, setRequests] = useState<RequestView[]>([]);
  const [rolesByRequest, setRolesByRequest] = useState<Record<string, string>>({});
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [helpOpen, setHelpOpen] = useState(false);
  const { setError, setMessage } = useAlertMessages();

  const loadRequests = useCallback(async () => {
    setError("");
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    const { data: roles, error: roleError } = await supabase.from("user_roles").select("role").eq("user_id", user.id).eq("is_active", true);
    if (roleError || !roles?.some((item) => item.role === "director_general")) {
      setError("این بخش فقط برای مدیرکل فعال است.");
      setLoading(false);
      return;
    }
    const { data, error: requestError } = await supabase.from("user_requests").select("id,user_id,status,requested_at,assigned_role,decision_reason").order("requested_at", { ascending: false });
    if (requestError) { setError("دریافت درخواست‌ها انجام نشد. سطح دسترسی پایگاه داده را بررسی کنید."); setLoading(false); return; }
    const rows = (data || []) as RequestRow[];
    const ids = [...new Set(rows.map((item) => item.user_id))];
    const { data: profiles, error: profileError } = ids.length
      ? await supabase.from("profiles").select("id,username,full_name,created_at").in("id", ids)
      : { data: [], error: null };
    if (profileError) setError("اطلاعات پروفایل برخی کاربران دریافت نشد.");
    const byId = new Map(((profiles || []) as ProfileRow[]).map((item) => [item.id, item]));
    setRequests(rows.map((item) => ({ ...item, profile: byId.get(item.user_id) })));
    setLoading(false);
  }, [router]);

  useEffect(() => { void loadRequests(); }, [loadRequests]);
  useRealtimeRefresh(LIVE_TABLES, loadRequests);

  async function decide(requestId: string, decision: "approved" | "rejected") {
    const reason = reasons[requestId]?.trim() || "";
    if (decision === "rejected" && !reason) { setError("برای رد درخواست، درج دلیل الزامی است."); return; }
    setBusyId(requestId); setError(""); setMessage("");
    const { error: rpcError } = await createClient().rpc("decide_user_request", {
      p_request_id: requestId,
      p_decision: decision,
      p_role: decision === "approved" ? (rolesByRequest[requestId] || "followup_expert") : null,
      p_reason: reason || null,
    });
    if (rpcError) setError(rpcError.message || "ثبت تصمیم انجام نشد.");
    else { setMessage(decision === "approved" ? "درخواست تأیید و نقش کاربر تعیین شد." : "درخواست با ثبت دلیل رد شد."); await loadRequests(); }
    setBusyId(null);
  }

  const pending = requests.filter((item) => item.status === "pending");
  const approved = requests.filter((item) => item.status === "approved").length;
  const rejected = requests.filter((item) => item.status === "rejected").length;

  return (
    <main className="min-h-screen bg-[#F7FAF7] px-4 py-6 text-[#1A3637] sm:px-6 sm:py-8" dir="rtl">
      <div className="mx-auto max-w-7xl">
        <header className="relative overflow-hidden rounded-[24px] bg-gradient-to-l from-[#1A3637] via-[#214B43] to-[#187A4F] px-4 py-3 text-white shadow-[0_8px_28px_rgba(26,54,55,0.12)] sm:px-5 sm:py-4">
          <div className="pointer-events-none absolute -left-10 -top-14 h-40 w-40 rounded-full border-[22px] border-white/[0.05]" />
          <div className="relative flex items-center justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/10 text-[#F2A18F]">
                <Users size={21} strokeWidth={1.8} />
              </div>
              <h1 className="text-xl font-black sm:text-2xl">مدیریت کاربران</h1>
              <div className="relative">
                <button type="button" aria-label="راهنمای مدیریت کاربران" aria-expanded={helpOpen} onClick={() => setHelpOpen(value => !value)} className="inline-flex h-8 w-8 items-center justify-center rounded-full text-white/90 transition hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white">
                  <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9"/><path d="M9.7 9a2.35 2.35 0 1 1 3.9 1.75c-1.1.9-1.6 1.25-1.6 2.75M12 17h.01" strokeLinecap="round"/></svg>
                </button>
              </div>
            </div>
            <span className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3 py-2 text-xs font-bold text-white">
              <ShieldCheck size={16} /> دسترسی مدیرکل
            </span>
            {helpOpen && <div dir="rtl" role="note" className="absolute left-1/2 top-1/2 z-20 w-[min(380px,calc(100vw-180px))] -translate-x-1/2 -translate-y-1/2 rounded-xl border border-white/20 bg-[#173E36] p-3 text-xs leading-6 text-white shadow-xl">بررسی درخواست‌های عضویت، تعیین نقش و مشاهده سوابق تصمیم‌های مدیریتی.</div>}
          </div>
        </header>

        <section aria-label="آمار درخواست‌ها" className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          <article className="rounded-2xl border border-[#1A3637]/[0.07] bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-[#718078]">کل درخواست‌ها</span><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#187A4F]"><ClipboardList size={18}/></span></div>
            <p className="mt-3 text-3xl font-black tabular-nums">{requests.length}</p>
            <p className="mt-1 text-[11px] text-[#87938B]">تمام درخواست‌های ثبت‌شده</p>
          </article>
          <article className="rounded-2xl border border-[#1A3637]/[0.07] bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-[#718078]">در انتظار بررسی</span><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFF3E8] text-[#C77A32]"><Clock3 size={18}/></span></div>
            <p className="mt-3 text-3xl font-black tabular-nums text-[#B8752F]">{pending.length}</p>
            <p className="mt-1 text-[11px] text-[#87938B]">نیازمند تصمیم مدیرکل</p>
          </article>
          <article className="rounded-2xl border border-[#1A3637]/[0.07] bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-[#718078]">تأییدشده</span><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#187A4F]"><UserCheck size={18}/></span></div>
            <p className="mt-3 text-3xl font-black tabular-nums text-[#187A4F]">{approved}</p>
            <p className="mt-1 text-[11px] text-[#87938B]">عضویت‌های تأییدشده</p>
          </article>
          <article className="rounded-2xl border border-[#1A3637]/[0.07] bg-white p-4 shadow-sm sm:p-5">
            <div className="flex items-center justify-between gap-2"><span className="text-xs font-semibold text-[#718078]">ردشده</span><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFF0EC] text-[#D65D46]"><XCircle size={18}/></span></div>
            <p className="mt-3 text-3xl font-black tabular-nums text-[#C65A45]">{rejected}</p>
            <p className="mt-1 text-[11px] text-[#87938B]">درخواست‌های ردشده</p>
          </article>
        </section>

        <section className="mt-7">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-xs font-bold text-[#187A4F]">اقدام مدیریتی</p><h2 className="mt-1 text-xl font-black">درخواست‌های در انتظار بررسی</h2><p className="mt-1 text-xs text-[#87938B]">نقش مناسب را تعیین کنید و سپس درخواست را تأیید یا رد کنید.</p></div>
            <button onClick={() => {setLoading(true);void loadRequests();}} disabled={loading} className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[#187A4F]/20 bg-white px-3.5 py-2 text-xs font-bold text-[#187A4F] transition hover:bg-[#EAF3ED] disabled:opacity-50"><RefreshCw size={15} className={loading ? "animate-spin" : ""}/> به‌روزرسانی</button>
          </div>
          {loading ? (
            <div className="rounded-2xl border border-[#1A3637]/10 bg-white py-14 text-center text-sm text-[#718078]"><RefreshCw size={20} className="mx-auto mb-3 animate-spin text-[#187A4F]"/>در حال دریافت اطلاعات کاربران…</div>
          ) : pending.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#187A4F]/25 bg-white px-5 py-12 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EAF3ED] text-[#187A4F]"><CheckCircle2 size={26}/></span>
              <h3 className="mt-4 font-black">درخواستی برای بررسی وجود ندارد</h3>
              <p className="mt-2 text-sm text-[#87938B]">در حال حاضر همه درخواست‌های ثبت‌شده تعیین تکلیف شده‌اند.</p>
            </div>
          ) : (
            <div className="grid gap-4 xl:grid-cols-2">
              {pending.map((item) => (
                <article key={item.id} className="overflow-hidden rounded-2xl border border-[#1A3637]/10 bg-white shadow-sm transition hover:border-[#187A4F]/25 hover:shadow-md">
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1A3637]/[0.07] bg-[#FBFDFC] p-4 sm:p-5">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#187A4F]"><UserRound size={21}/></span>
                      <div className="min-w-0"><h3 className="truncate font-black">{item.profile?.full_name || "کاربر بدون پروفایل"}</h3><p className="mt-1 truncate text-xs text-[#87938B]" dir="ltr">@{item.profile?.username || "unknown"}</p></div>
                    </div>
                    <span className="rounded-full bg-[#FFF3E8] px-3 py-1.5 text-[11px] font-bold text-[#A9692D]">{statusLabels[item.status] || "وضعیت نامشخص"}</span>
                  </div>
                  <div className="p-4 sm:p-5">
                    <p className="flex items-center gap-2 text-xs text-[#718078]"><CalendarClock size={15} className="text-[#187A4F]"/> زمان درخواست: {new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Tehran" }).format(new Date(item.requested_at))}</p>
                    <div className="mt-5 grid gap-3 sm:grid-cols-2">
                      <label className="block text-xs font-bold text-[#40564C]">نقش پیشنهادی
                        <select value={rolesByRequest[item.id] || "followup_expert"} onChange={(e) => setRolesByRequest((current) => ({ ...current, [item.id]: e.target.value }))} className="mt-2 min-h-11 w-full rounded-xl border border-[#1A3637]/15 bg-white px-3 text-sm font-normal text-[#1A3637] outline-none transition focus:border-[#187A4F] focus:ring-2 focus:ring-[#187A4F]/15">
                          <option value="followup_expert">کارشناس پیگیری</option><option value="responsible_expert">کارشناس مسئول</option>
                        </select>
                      </label>
                      <label className="block text-xs font-bold text-[#40564C]">دلیل رد درخواست <span className="font-normal text-[#9AA39D]">(در صورت رد الزامی است)</span>
                        <input value={reasons[item.id] || ""} onChange={(e) => setReasons((current) => ({...current, [item.id]: e.target.value}))} className="mt-2 min-h-11 w-full rounded-xl border border-[#1A3637]/15 bg-white px-3 text-sm font-normal text-[#1A3637] outline-none transition placeholder:text-[#A0AAA3] focus:border-[#D96A52] focus:ring-2 focus:ring-[#D96A52]/15" placeholder="دلیل تصمیم را وارد کنید"/>
                      </label>
                    </div>
                    <div className="mt-5 flex flex-col gap-2 sm:flex-row">
                      <button disabled={busyId === item.id} onClick={() => void decide(item.id, "approved")} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[#187A4F] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#12633F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50">{busyId === item.id ? <RefreshCw size={16} className="animate-spin"/> : <CheckCircle2 size={17}/>} {busyId === item.id ? "در حال ثبت…" : "تأیید و تخصیص نقش"}</button>
                      <button disabled={busyId === item.id} onClick={() => void decide(item.id, "rejected")} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[#D96A52]/30 bg-[#FFF8F5] px-5 py-3 text-sm font-bold text-[#C65A45] transition hover:bg-[#FFF0EC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#D96A52] disabled:cursor-not-allowed disabled:opacity-50"><XCircle size={16}/> رد درخواست</button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="mt-8">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div><p className="text-xs font-bold text-[#187A4F]">آرشیو تصمیم‌ها</p><h2 className="mt-1 text-xl font-black">سوابق درخواست‌ها</h2><p className="mt-1 text-xs text-[#87938B]">فهرست درخواست‌هایی که قبلاً بررسی و تعیین تکلیف شده‌اند.</p></div>
            <span className="rounded-full bg-[#EAF3ED] px-3 py-1.5 text-xs font-bold text-[#187A4F]">{requests.length - pending.length} سابقه</span>
          </div>
          <div className="overflow-hidden rounded-2xl border border-[#1A3637]/10 bg-white shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[680px] text-right text-sm">
                <thead className="bg-[#F1F6F2] text-xs font-bold text-[#52665A]"><tr><th className="px-5 py-4">کاربر</th><th className="px-5 py-4">وضعیت</th><th className="px-5 py-4">نقش تعیین‌شده</th><th className="px-5 py-4">توضیح تصمیم</th></tr></thead>
                <tbody>
                  {requests.filter((item)=>item.status!=="pending").map((item)=><tr key={item.id} className="border-t border-[#1A3637]/[0.07] transition hover:bg-[#FBFDFC]"><td className="px-5 py-4"><span className="block font-bold">{item.profile?.full_name || "—"}</span><span className="mt-1 block text-[11px] text-[#87938B]" dir="ltr">@{item.profile?.username || "unknown"}</span></td><td className="px-5 py-4"><span className={`inline-flex rounded-full px-3 py-1.5 text-[11px] font-bold ${item.status === "approved" ? "bg-[#EAF3ED] text-[#187A4F]" : "bg-[#FFF0EC] text-[#C65A45]"}`}>{statusLabels[item.status] || "وضعیت نامشخص"}</span></td><td className="px-5 py-4">{item.assigned_role ? roleLabels[item.assigned_role] || "نقش نامشخص" : "—"}</td><td className="max-w-sm whitespace-normal px-5 py-4 text-xs leading-6 text-[#718078]">{item.decision_reason || "—"}</td></tr>)}
                  {requests.every((item)=>item.status==="pending") && <tr><td colSpan={4} className="px-5 py-10 text-center text-sm text-[#87938B]">هنوز سابقه‌ای برای نمایش وجود ندارد.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
