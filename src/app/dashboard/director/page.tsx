"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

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
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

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
  return <main className="min-h-screen px-5 py-8 sm:px-8">
    <div className="mx-auto max-w-6xl">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div><p className="text-sm font-bold text-[#17794F]">مدیریت کاربران</p><h1 className="mt-2 text-2xl font-black">درخواست‌های عضویت</h1></div>
        <button onClick={() => router.push("/dashboard")} className="rounded-xl border border-[#1A3537]/15 px-4 py-2 text-sm font-bold">بازگشت به داشبورد</button>
      </header>
      <div className="mt-7 grid grid-cols-2 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl bg-[#1A3537] p-5 text-[#FFFAF0]"><p className="text-xs text-white/65">کل درخواست‌ها</p><p className="mt-2 text-3xl font-black">{requests.length}</p></div>
        <div className="rounded-2xl bg-[#EEEFE3] p-5"><p className="text-xs text-[#818169]">در انتظار بررسی</p><p className="mt-2 text-3xl font-black text-[#17794F]">{pending.length}</p></div>
        <div className="col-span-2 rounded-2xl bg-[#FFFAF0] p-5 sm:col-span-1"><p className="text-xs text-[#818169]">نقش‌های قابل واگذاری</p><p className="mt-2 text-sm font-bold">کارشناس مسئول و کارشناس پیگیری</p></div>
      </div>
      {error && <p role="alert" className="mt-5 rounded-xl bg-red-50 p-4 text-sm leading-7 text-red-700">{error}</p>}
      {message && <p role="status" className="mt-5 rounded-xl bg-[#EEEFE3] p-4 text-sm text-[#17794F]">{message}</p>}
      <section className="mt-8">
        <div className="flex items-center justify-between"><h2 className="text-lg font-black">درخواست‌های در انتظار</h2><button onClick={() => {setLoading(true);void loadRequests();}} className="text-sm font-bold text-[#17794F]">به‌روزرسانی</button></div>
        {loading ? <p className="py-12 text-center text-sm text-[#818169]">در حال دریافت اطلاعات…</p> : pending.length === 0 ? <div className="mt-4 rounded-2xl border border-dashed border-[#1A3537]/20 p-10 text-center text-sm text-[#818169]">در حال حاضر درخواست جدیدی برای بررسی وجود ندارد.</div> : <div className="mt-4 space-y-4">
          {pending.map((item) => <article key={item.id} className="rounded-2xl border border-[#1A3537]/10 bg-white p-5 sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3"><div><h3 className="font-black">{item.profile?.full_name || "کاربر بدون پروفایل"}</h3><p className="mt-1 text-xs text-[#818169]" dir="ltr">@{item.profile?.username || "unknown"}</p></div><span className="rounded-full bg-[#EEEFE3] px-3 py-1.5 text-xs font-bold text-[#17794F]">{statusLabels[item.status] || item.status}</span></div>
            <p className="mt-3 text-xs text-[#818169]">زمان درخواست: {new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "long", timeStyle: "short", timeZone: "Asia/Tehran" }).format(new Date(item.requested_at))}</p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-bold">نقش پیشنهادی<select value={rolesByRequest[item.id] || "followup_expert"} onChange={(e) => setRolesByRequest((current) => ({ ...current, [item.id]: e.target.value }))} className="mt-2 w-full rounded-xl border border-[#1A3537]/15 bg-white px-3 py-3 font-normal"><option value="followup_expert">کارشناس پیگیری</option><option value="responsible_expert">کارشناس مسئول</option></select></label>
              <label className="text-sm font-bold">دلیل رد (در صورت رد درخواست)<input value={reasons[item.id] || ""} onChange={(e) => setReasons((current) => ({...current, [item.id]: e.target.value}))} className="mt-2 w-full rounded-xl border border-[#1A3537]/15 px-3 py-3 font-normal" placeholder="برای رد درخواست الزامی است" /></label>
            </div>
            <div className="mt-5 flex flex-wrap gap-3"><button disabled={busyId === item.id} onClick={() => void decide(item.id, "approved")} className="rounded-xl bg-[#17794F] px-5 py-3 text-sm font-bold text-white disabled:opacity-50">{busyId === item.id ? "در حال ثبت…" : "تأیید و تخصیص نقش"}</button><button disabled={busyId === item.id} onClick={() => void decide(item.id, "rejected")} className="rounded-xl border border-[#F36241]/40 px-5 py-3 text-sm font-bold text-[#C34D32] disabled:opacity-50">رد درخواست</button></div>
          </article>)}
        </div>}
      </section>
      <section className="mt-10"><h2 className="text-lg font-black">سوابق درخواست‌ها</h2><div className="mt-4 overflow-x-auto rounded-2xl border border-[#1A3537]/10 bg-white"><table className="w-full min-w-[620px] text-right text-sm"><thead className="bg-[#EEEFE3]"><tr><th className="p-4">کاربر</th><th className="p-4">وضعیت</th><th className="p-4">نقش تعیین‌شده</th><th className="p-4">توضیح تصمیم</th></tr></thead><tbody>{requests.filter((item)=>item.status!=="pending").map((item)=><tr key={item.id} className="border-t border-[#1A3537]/10"><td className="p-4">{item.profile?.full_name || "—"}</td><td className="p-4">{statusLabels[item.status] || item.status}</td><td className="p-4">{item.assigned_role ? roleLabels[item.assigned_role] || item.assigned_role : "—"}</td><td className="p-4">{item.decision_reason || "—"}</td></tr>)}</tbody></table></div></section>
    </div>
  </main>;
}
