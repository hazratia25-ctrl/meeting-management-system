"use client";

import { useAlertMessages } from "@/components/system-alerts";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  CheckCircle2,
  CircleAlert,
  Eye,
  EyeOff,
  Globe2,
  LoaderCircle,
  Phone,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  UserRound,
  Users,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { useRealtimeRefresh } from "@/hooks/use-realtime-refresh";
import { EmptyState } from "@/components/ui/empty-state";
import { SkeletonRow } from "@/components/ui/skeleton";

const LIVE_TABLES = ["public_contacts", "profiles", "user_roles"] as const;

type Expert = {
  id: string;
  full_name: string;
  avatar_path: string | null;
  phone: string | null;
  internal_extension: string | null;
  eitaa_id: string | null;
  public_contact_approved: boolean;
};

type PublicContact = {
  id: string;
  user_id: string;
  is_published: boolean;
};

type ListFilter = "all" | "published" | "ready" | "consent";

function getInitials(name: string) {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0] || "").join("") || "؟";
}

function InfoItem({
  icon: Icon,
  label,
  value,
}: {
  icon: typeof Phone;
  label: string;
  value: string;
}) {
  return (
    <div className="flex min-w-0 items-center gap-2.5 rounded-xl border border-[#E8EEE9] bg-[#FAFCFA] px-3 py-2.5">
      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#EAF3ED] text-[#187A4F]">
        <Icon size={15} strokeWidth={2} aria-hidden="true" />
      </span>
      <div className="min-w-0">
        <p className="text-[10px] font-medium text-[#7B8580]">{label}</p>
        <p dir="auto" className="mt-0.5 truncate text-xs font-bold text-[#1A3637]">
          {value}
        </p>
      </div>
    </div>
  );
}

export default function PublicInfoAdmin() {
  const router = useRouter();
  const [experts, setExperts] = useState<Expert[]>([]);
  const [publishedContacts, setPublishedContacts] = useState<PublicContact[]>([]);
  const [busyRow, setBusyRow] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<ListFilter>("all");
  const { setError, setMessage } = useAlertMessages();

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const supabase = createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      router.replace("/login");
      setLoading(false);
      return;
    }

    const { data: roles, error: roleCheckError } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", user.id)
      .eq("is_active", true);
    if (roleCheckError) {
      setError("بررسی سطح دسترسی انجام نشد.");
      setLoading(false);
      return;
    }
    if (!roles?.some((role) => role.role === "director_general")) {
      setError("مدیریت اطلاعات عمومی فقط در اختیار مدیرکل است.");
      setLoading(false);
      return;
    }

    const [
      { data: roleRows, error: roleError },
      { data: contacts, error: contactsError },
    ] = await Promise.all([
      supabase.from("user_roles").select("user_id").eq("role", "followup_expert").eq("is_active", true),
      supabase.from("public_contacts").select("id,user_id,is_published"),
    ]);
    if (roleError || contactsError) {
      setError("دریافت اطلاعات عمومی ممکن نشد؛ دسترسی‌ها و ارتباط پایگاه داده را بررسی کنید.");
      setLoading(false);
      return;
    }

    const ids = (roleRows || []).map((row) => row.user_id);
    const { data: profiles, error: profilesError } = ids.length
      ? await supabase
          .from("profiles")
          .select("id,full_name,avatar_path,phone,internal_extension,eitaa_id,public_contact_approved")
          .in("id", ids)
          .eq("is_active", true)
          .order("full_name")
      : { data: [], error: null };

    if (profilesError) {
      setError("دریافت پروفایل کارشناسان پیگیری ممکن نشد.");
      setLoading(false);
      return;
    }
    setExperts((profiles || []) as Expert[]);
    setPublishedContacts((contacts || []) as PublicContact[]);
    setLoading(false);
  }, [router, setError]);

  useEffect(() => {
    void load();
  }, [load]);

  useRealtimeRefresh(LIVE_TABLES, load);

  async function toggleContact(expert: Expert) {
    setBusyRow(expert.id);
    setError("");
    setMessage("");
    if (!expert.public_contact_approved) {
      setError("این کارشناس هنوز رضایت انتشار عمومی را ثبت نکرده است؛ امکان انتشار اطلاعات او وجود ندارد.");
      setBusyRow(null);
      return;
    }

    const existing = publishedContacts.find((contact) => contact.user_id === expert.id);
    const nextPublished = !existing?.is_published;
    const payload = {
      user_id: expert.id,
      display_name: expert.full_name,
      avatar_path: expert.avatar_path,
      phone: expert.phone,
      internal_extension: expert.internal_extension,
      eitaa_id: expert.eitaa_id,
      is_published: nextPublished,
    };
    const { error: saveError } = await createClient()
      .from("public_contacts")
      .upsert(payload, { onConflict: "user_id" });

    if (saveError) {
      setError("ذخیره وضعیت انتشار اطلاعات تماس انجام نشد: " + saveError.message);
    } else {
      setMessage(nextPublished
        ? "اطلاعات تماس کارشناس در صفحه عمومی منتشر شد."
        : "انتشار اطلاعات تماس کارشناس متوقف شد.");
      await load();
    }
    setBusyRow(null);
  }

  const publishedIds = useMemo(
    () => new Set(publishedContacts.filter((contact) => contact.is_published).map((contact) => contact.user_id)),
    [publishedContacts],
  );
  const summary = useMemo(() => {
    const consented = experts.filter((expert) => expert.public_contact_approved).length;
    const published = experts.filter((expert) => publishedIds.has(expert.id)).length;
    return {
      total: experts.length,
      consented,
      published,
      awaiting: experts.length - consented,
    };
  }, [experts, publishedIds]);

  const filterCounts: Record<ListFilter, number> = {
    all: summary.total,
    published: summary.published,
    ready: Math.max(summary.consented - summary.published, 0),
    consent: summary.awaiting,
  };

  const filteredExperts = useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase("fa");
    return experts.filter((expert) => {
      const published = publishedIds.has(expert.id);
      const matchesFilter =
        activeFilter === "all" ||
        (activeFilter === "published" && published) ||
        (activeFilter === "ready" && expert.public_contact_approved && !published) ||
        (activeFilter === "consent" && !expert.public_contact_approved);
      const searchable = [
        expert.full_name,
        expert.phone || "",
        expert.internal_extension || "",
        expert.eitaa_id || "",
      ].join(" ").toLocaleLowerCase("fa");
      return matchesFilter && (!normalizedQuery || searchable.includes(normalizedQuery));
    });
  }, [activeFilter, experts, publishedIds, query]);

  const filters: { id: ListFilter; label: string }[] = [
    { id: "all", label: "همه کارشناسان" },
    { id: "published", label: "منتشرشده" },
    { id: "ready", label: "آماده انتشار" },
    { id: "consent", label: "بدون رضایت" },
  ];

  return (
    <main dir="rtl" className="min-h-screen bg-[#F7F9F7] px-4 py-6 text-[#1A3637] sm:px-6 sm:py-8 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <div className="mb-6 flex justify-end">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#DCE7DE] bg-white px-4 text-xs font-bold text-[#425B4C] shadow-sm transition hover:border-[#187A4F]/35 hover:text-[#187A4F] disabled:cursor-wait disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2"
          >
            <RefreshCw size={15} className={loading ? "animate-spin" : ""} aria-hidden="true" />
            تازه‌سازی اطلاعات
          </button>
        </div>

        <header className="relative overflow-hidden rounded-[26px] border border-[#E8EEE8] bg-white p-5 shadow-[0_8px_30px_rgba(26,54,55,0.045)] sm:p-7">
          <div className="pointer-events-none absolute -left-12 -top-16 h-48 w-48 rounded-full bg-[#EAF3ED] blur-3xl" />
          <div className="relative flex items-center gap-4">
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#EAF3ED] text-[#187A4F] ring-1 ring-[#187A4F]/10 sm:h-16 sm:w-16">
              <Globe2 size={29} strokeWidth={1.8} aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#187A4F]">مدیریت سامانه</p>
              <h1 className="mt-1 text-xl font-black tracking-tight text-[#1A3637] sm:text-2xl">
                اطلاعات عمومی
              </h1>
            </div>
            <button
              type="button"
              onClick={() => void load()}
              disabled={loading}
              className="mr-auto inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl border border-[#DCE7DE] bg-white px-3.5 text-xs font-bold text-[#425B4C] shadow-sm transition hover:border-[#187A4F]/35 hover:text-[#187A4F] disabled:cursor-wait disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2"
            >
              <RefreshCw size={15} className={loading ? "animate-spin" : ""} aria-hidden="true" />
              تازه‌سازی اطلاعات
            </button>
          </div>
        </header>

        <section aria-label="خلاصه وضعیت انتشار" className="mt-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <div className="rounded-2xl border border-[#E5ECE6] bg-white p-4 shadow-[0_4px_18px_rgba(26,54,55,0.035)] sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#6B7770]">کارشناسان فعال</span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EEF3F0] text-[#415E4E]"><Users size={18} aria-hidden="true" /></span>
            </div>
            <p className="mt-3 text-2xl font-black tabular-nums text-[#1A3637]">{summary.total.toLocaleString("fa-IR")}</p>
          </div>
          <div className="rounded-2xl border border-[#E5ECE6] bg-white p-4 shadow-[0_4px_18px_rgba(26,54,55,0.035)] sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#6B7770]">دارای رضایت</span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF4ED] text-[#187A4F]"><BadgeCheck size={18} aria-hidden="true" /></span>
            </div>
            <p className="mt-3 text-2xl font-black tabular-nums text-[#187A4F]">{summary.consented.toLocaleString("fa-IR")}</p>
          </div>
          <div className="rounded-2xl border border-[#E5ECE6] bg-white p-4 shadow-[0_4px_18px_rgba(26,54,55,0.035)] sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#6B7770]">در حال انتشار</span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF4ED] text-[#187A4F]"><Eye size={18} aria-hidden="true" /></span>
            </div>
            <p className="mt-3 text-2xl font-black tabular-nums text-[#187A4F]">{summary.published.toLocaleString("fa-IR")}</p>
          </div>
          <div className="rounded-2xl border border-[#F0E2DC] bg-white p-4 shadow-[0_4px_18px_rgba(26,54,55,0.035)] sm:p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold text-[#6B7770]">در انتظار رضایت</span>
              <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFF1EB] text-[#C45C3C]"><CircleAlert size={18} aria-hidden="true" /></span>
            </div>
            <p className="mt-3 text-2xl font-black tabular-nums text-[#B9573A]">{summary.awaiting.toLocaleString("fa-IR")}</p>
          </div>
        </section>

        <section className="mt-7">
          <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="text-lg font-black text-[#1A3637] sm:text-xl">اطلاعات تماس کارشناسان پیگیری</h2>
              <p className="mt-1 text-xs text-[#77827B]">وضعیت رضایت و انتشار اطلاعات هر کارشناس</p>
            </div>
            <span className="rounded-full border border-[#DCE8DF] bg-white px-3 py-1.5 text-xs font-bold text-[#52675A]">
              {filteredExperts.length.toLocaleString("fa-IR")} از {experts.length.toLocaleString("fa-IR")} کارشناس
            </span>
          </div>

          <div className="rounded-2xl border border-[#E5ECE6] bg-white p-3 shadow-[0_5px_22px_rgba(26,54,55,0.035)] sm:p-4">
            <label htmlFor="public-info-search" className="sr-only">جست‌وجوی کارشناس</label>
            <div className="relative">
              <Search size={18} className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[#89948D]" aria-hidden="true" />
              <input
                id="public-info-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="جست‌وجو بر اساس نام، شماره تماس، داخلی یا شناسه ایتا"
                className="h-12 w-full rounded-xl border border-[#E5ECE6] bg-[#FAFCFA] pe-11 ps-4 text-sm text-[#1A3637] outline-none transition placeholder:text-[#9AA39D] focus:border-[#187A4F]/55 focus:bg-white focus:ring-4 focus:ring-[#187A4F]/8"
              />
            </div>

            <div className="mt-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label="فیلتر کارشناسان">
              {filters.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  aria-pressed={activeFilter === filter.id}
                  onClick={() => setActiveFilter(filter.id)}
                  className={
                    "inline-flex min-h-10 shrink-0 items-center gap-2 rounded-xl border px-3.5 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2 " +
                    (activeFilter === filter.id
                      ? "border-[#187A4F] bg-[#187A4F] text-white shadow-sm"
                      : "border-[#E5ECE6] bg-white text-[#66736B] hover:border-[#BCD2C1] hover:bg-[#F7FAF7]")
                  }
                >
                  {filter.label}
                  <span className={
                    "rounded-md px-1.5 py-0.5 text-[10px] tabular-nums " +
                    (activeFilter === filter.id ? "bg-white/15 text-white" : "bg-[#F0F4F0] text-[#637168]")
                  }>
                    {filterCounts[filter.id].toLocaleString("fa-IR")}
                  </span>
                </button>
              ))}
            </div>
          </div>

          <div className="mt-4">
            {loading ? (
              <div className="grid gap-3 md:grid-cols-2">
                <div className="rounded-2xl border border-[#E5ECE6] bg-white p-4"><SkeletonRow shimmer /><SkeletonRow shimmer /></div>
                <div className="rounded-2xl border border-[#E5ECE6] bg-white p-4"><SkeletonRow shimmer /><SkeletonRow shimmer /></div>
              </div>
            ) : experts.length === 0 ? (
              <div className="rounded-2xl border border-[#E5ECE6] bg-white p-5">
                <EmptyState
                  title="کارشناس پیگیری فعالی وجود ندارد"
                  description="کارشناسان فعال پس از ثبت اطلاعات پروفایل در این فهرست ظاهر می‌شوند."
                />
              </div>
            ) : filteredExperts.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[#D7E2D9] bg-white px-5 py-12 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F0F4F0] text-[#728078]"><Search size={21} aria-hidden="true" /></div>
                <h3 className="mt-3 text-sm font-black text-[#1A3637]">کارشناسی پیدا نشد</h3>
                <p className="mt-1 text-xs text-[#7B8580]">عبارت جست‌وجو یا فیلتر انتخاب‌شده را تغییر دهید.</p>
                <button type="button" onClick={() => { setQuery(""); setActiveFilter("all"); }} className="mt-4 min-h-10 rounded-xl px-4 text-xs font-bold text-[#187A4F] transition hover:bg-[#EDF5EF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]">
                  پاک‌کردن جست‌وجو و فیلتر
                </button>
              </div>
            ) : (
              <div className="grid gap-3.5 md:grid-cols-2">
                {filteredExperts.map((expert) => {
                  const published = publishedIds.has(expert.id);
                  const busy = busyRow === expert.id;
                  return (
                    <article
                      key={expert.id}
                      className="group rounded-2xl border border-[#E3EBE4] bg-white p-4 shadow-[0_5px_20px_rgba(26,54,55,0.035)] transition duration-200 hover:-translate-y-0.5 hover:border-[#C8DCCE] hover:shadow-[0_12px_28px_rgba(26,54,55,0.075)] sm:p-5"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-[#EAF3ED] text-base font-black text-[#187A4F] ring-1 ring-[#187A4F]/10">
                            {getInitials(expert.full_name)}
                          </div>
                          <div className="min-w-0">
                            <h3 className="truncate text-sm font-black text-[#1A3637]">{expert.full_name}</h3>
                            <p className="mt-1 text-[11px] text-[#87918A]">کارشناس پیگیری</p>
                          </div>
                        </div>
                        <span className={
                          "inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1.5 text-[10px] font-bold " +
                          (published ? "bg-[#EAF5ED] text-[#187A4F]" : "bg-[#F1F4F1] text-[#68756D]")
                        }>
                          {published ? <Eye size={12} aria-hidden="true" /> : <EyeOff size={12} aria-hidden="true" />}
                          {published ? "منتشرشده" : "منتشرنشده"}
                        </span>
                      </div>

                      <div className="mt-4 flex items-center gap-2 border-t border-[#EEF2EE] pt-3">
                        {expert.public_contact_approved ? (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#187A4F]">
                            <CheckCircle2 size={14} aria-hidden="true" />
                            رضایت انتشار ثبت شده
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-[#B9573A]">
                            <ShieldCheck size={14} aria-hidden="true" />
                            رضایت انتشار ثبت نشده
                          </span>
                        )}
                      </div>

                      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <InfoItem icon={Phone} label="شماره تماس" value={expert.phone || "ثبت نشده"} />
                        <InfoItem icon={Smartphone} label="شماره داخلی" value={expert.internal_extension || "ثبت نشده"} />
                        <div className="sm:col-span-2">
                          <InfoItem icon={UserRound} label="شناسه ایتا" value={expert.eitaa_id || "ثبت نشده"} />
                        </div>
                      </div>

                      <div className="mt-4 flex flex-col gap-2 border-t border-[#EEF2EE] pt-4 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-[10px] leading-5 text-[#849087]">
                          {expert.public_contact_approved
                            ? "امکان تغییر وضعیت انتشار وجود دارد."
                            : "انتشار پس از ثبت رضایت کارشناس فعال می‌شود."}
                        </p>
                        <button
                          type="button"
                          disabled={!expert.public_contact_approved || busy}
                          onClick={() => void toggleContact(expert)}
                          title={!expert.public_contact_approved ? "انتشار بدون رضایت کارشناس امکان‌پذیر نیست" : undefined}
                          className={
                            "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 text-xs font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50 " +
                            (published
                              ? "border border-[#F0D8CF] bg-[#FFF5F1] text-[#B9573A] hover:bg-[#FDEBE4] focus-visible:ring-[#C45C3C]"
                              : "bg-[#187A4F] text-white shadow-sm shadow-[#187A4F]/15 hover:bg-[#126641] focus-visible:ring-[#187A4F]")
                          }
                        >
                          {busy ? (
                            <LoaderCircle size={15} className="animate-spin" aria-hidden="true" />
                          ) : published ? (
                            <EyeOff size={15} aria-hidden="true" />
                          ) : (
                            <Globe2 size={15} aria-hidden="true" />
                          )}
                          {busy ? "در حال ذخیره…" : published ? "توقف انتشار" : expert.public_contact_approved ? "انتشار اطلاعات تماس" : "در انتظار رضایت"}
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
