"use client";

import { useAlertMessages } from "@/components/system-alerts";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { useRealtimeRefresh } from "@/hooks/use-realtime-refresh";

const LIVE_TABLES = ["audit_logs", "profiles"] as const;

type AuditLog = { id: number; actor_id: string | null; entity_type: string; entity_id: string | null; operation: string; old_data: Record<string, unknown> | null; new_data: Record<string, unknown> | null; reason: string | null; request_id: string | null; created_at: string };
type Profile = { id: string; full_name: string; username: string };

const operationLabels: Record<string, string> = { INSERT: "ایجاد", UPDATE: "ویرایش", DELETE: "حذف" };

export default function AuditPage() {
  const router = useRouter();
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [profiles, setProfiles] = useState<Record<string, Profile>>({});
  const [entity, setEntity] = useState("all");
  const [operation, setOperation] = useState("all");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const { setError } = useAlertMessages();

  const load = useCallback(async () => {
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.replace("/login"); return; }
    const { data: roles } = await supabase.from("user_roles").select("role").eq("user_id", user.id).eq("is_active", true);
    if (!roles?.some((role) => role.role === "director_general")) { setError("مشاهده سوابق نظارتی فقط برای مدیرکل مجاز است."); setLoading(false); return; }
    const { data, error: queryError } = await supabase.from("audit_logs")
      .select("id,actor_id,entity_type,entity_id,operation,old_data,new_data,reason,request_id,created_at")
      .order("created_at", { ascending: false }).limit(1000);
    if (queryError) { setError("دریافت سوابق نظارتی ممکن نشد."); setLoading(false); return; }
    const rows = (data || []) as AuditLog[];
    setLogs(rows);
    const actorIds = [...new Set(rows.map((row) => row.actor_id).filter((id): id is string => Boolean(id)))];
    if (actorIds.length) {
      const { data: people } = await supabase.from("profiles").select("id,full_name,username").in("id", actorIds);
      setProfiles(Object.fromEntries(((people || []) as Profile[]).map((person) => [person.id, person])));
    }
    setLoading(false);
  }, [router]);

  useEffect(() => { void load(); }, [load]);
  useRealtimeRefresh(LIVE_TABLES, load);

  const filtered = useMemo(() => logs.filter((log) =>
    (entity === "all" || log.entity_type === entity) &&
    (operation === "all" || log.operation === operation) &&
    (!search || [log.entity_type, log.operation, log.reason || "", log.entity_id || "", profiles[log.actor_id || ""]?.full_name || "", profiles[log.actor_id || ""]?.username || ""].join(" ").toLowerCase().includes(search.toLowerCase())),
  ), [logs, entity, operation, search, profiles]);
  const entities = useMemo(() => [...new Set(logs.map((log) => log.entity_type))].sort(), [logs]);

  return (
    <main className="min-h-screen bg-[#FFFAF0] px-5 py-8 sm:px-8">
      <div className="mx-auto max-w-6xl">
        <button onClick={() => router.push("/dashboard")} className="text-sm font-bold text-[#17794F]">← داشبورد</button>
        <h1 className="mt-5 text-2xl font-black">سوابق نظارتی و تاریخچه تغییرات</h1>
        <p className="mt-2 text-sm leading-7 text-[#818169]">ثبت رویدادهای مهم سامانه شامل عامل، نوع عملیات، زمان و داده‌های قبل و بعد؛ این سوابق فقط برای مدیرکل قابل مشاهده‌اند.</p>
        
        <section className="mt-6 grid gap-3 rounded-2xl border border-[#1A3537]/10 bg-white p-5 sm:grid-cols-3">
          <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="جست‌وجوی کاربر، شناسه یا دلیل…" className="rounded-xl border px-3 py-2 text-sm" />
          <select value={entity} onChange={(event) => setEntity(event.target.value)} className="rounded-xl border bg-white px-3 py-2 text-sm"><option value="all">همه موجودیت‌ها</option>{entities.map((item) => <option key={item} value={item}>{item}</option>)}</select>
          <select value={operation} onChange={(event) => setOperation(event.target.value)} className="rounded-xl border bg-white px-3 py-2 text-sm"><option value="all">همه عملیات</option><option value="INSERT">ایجاد</option><option value="UPDATE">ویرایش</option><option value="DELETE">حذف</option></select>
        </section>
        <p className="mt-4 text-xs text-[#818169]">{new Intl.NumberFormat("fa-IR-u-ca-persian").format(filtered.length)} رویداد از {new Intl.NumberFormat("fa-IR-u-ca-persian").format(logs.length)} رویداد اخیر</p>
        {loading ? <p className="py-12 text-center text-sm text-[#818169]">در حال بارگذاری…</p>
          : filtered.length === 0 ? <p className="mt-5 rounded-xl border border-dashed p-8 text-center text-sm text-[#818169]">رویدادی با این مشخصات یافت نشد.</p>
          : <div className="mt-5 space-y-3">{filtered.map((log) => {
            const actor = log.actor_id ? profiles[log.actor_id] : null;
            return <article key={log.id} className="rounded-2xl border border-[#1A3537]/10 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div><h2 className="font-black">{log.entity_type} · {operationLabels[log.operation] || log.operation}</h2><p className="mt-1 text-xs text-[#818169]">{actor ? `${actor.full_name} (@${actor.username})` : "عامل نامشخص"} · {new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" }).format(new Date(log.created_at))}</p></div>
                <span className="rounded-full bg-[#EEEFE3] px-3 py-1 text-[10px] font-bold text-[#17794F]">شناسه رویداد: {log.id}</span>
              </div>
              {log.entity_id && <p className="mt-3 break-all text-[11px] text-[#818169]">شناسه رکورد: {log.entity_id}</p>}
              {log.reason && <p className="mt-3 rounded-xl bg-[#FFFAF0] p-3 text-xs leading-6">دلیل ثبت‌شده: {log.reason}</p>}
              <details className="mt-4"><summary className="cursor-pointer text-xs font-bold text-[#17794F]">مشاهده داده‌های قبل و بعد</summary><div className="mt-3 grid gap-3 md:grid-cols-2"><div><h3 className="mb-2 text-xs font-bold">داده قبلی</h3><pre dir="ltr" className="max-h-72 overflow-auto rounded-xl bg-[#F5F5F0] p-3 text-[10px] leading-5">{JSON.stringify(log.old_data, null, 2) || "—"}</pre></div><div><h3 className="mb-2 text-xs font-bold">داده جدید</h3><pre dir="ltr" className="max-h-72 overflow-auto rounded-xl bg-[#F5F5F0] p-3 text-[10px] leading-5">{JSON.stringify(log.new_data, null, 2) || "—"}</pre></div></div></details>
            </article>;
          })}</div>}
      </div>
    </main>
  );
}
