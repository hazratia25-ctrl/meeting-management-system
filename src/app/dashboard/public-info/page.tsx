"use client";

import { useAlertMessages } from "@/components/system-alerts";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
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
type PublicContact = { id: string; user_id: string; is_published: boolean };

export default function PublicInfoAdmin() {
  const router = useRouter();
  const [experts, setExperts] = useState<Expert[]>([]);
  const [publishedContacts, setPublishedContacts] = useState<PublicContact[]>([]);
  const [busyRow, setBusyRow] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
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

  return (
    <main className="min-h-screen px-5 py-8">
      <div className="mx-auto max-w-5xl">
        <button onClick={() => router.push("/dashboard")} className="text-sm font-bold text-[#17794F]">← داشبورد</button>
        <h1 className="mt-5 text-2xl font-black text-[#1A3537]">مدیریت اطلاعات عمومی</h1>
        <p className="mt-2 text-sm leading-7 text-[#818169]">
          در این بخش فقط انتشار اطلاعات تماس کارشناسان پیگیری با رضایت آنان مدیریت می‌شود؛ نمایش جلسات عمومی از طریق گزینه انتشار در فرم ثبت جلسه انجام می‌گیرد.
        </p>

        <section className="mt-8">
          <h2 className="text-lg font-black text-[#1A3537]">اطلاعات تماس کارشناسان پیگیری</h2>
          <p className="mt-2 text-sm leading-7 text-[#818169]">
            فقط کارشناسانی که در پروفایل خود رضایت انتشار را فعال کرده‌اند قابل انتشار هستند. لغو رضایت توسط کارشناس، انتشار را خودکار متوقف می‌کند.
          </p>
          <div className="mt-4 space-y-3">
            {loading ? (
              <div className="space-y-3"><SkeletonRow shimmer /><SkeletonRow shimmer /></div>
            ) : experts.map((expert, index) => {
              const contact = publishedContacts.find((item) => item.user_id === expert.id);
              const published = Boolean(contact?.is_published);
              return (
                <article key={expert.id} className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 ${index % 2 === 0 ? "border-[#DCE8DF] bg-[#F4F8F5]" : "border-[#F0DDD5] bg-[#FFF6F2]"}`}>
                  <div>
                    <h3 className="font-bold text-[#1A3537]">{expert.full_name}</h3>
                    <p className="mt-1 text-xs text-[#818169]">
                      {expert.phone ? "تلفن: " + expert.phone : "بدون تلفن"}
                      {expert.internal_extension ? " · داخلی: " + expert.internal_extension : ""}
                      {expert.eitaa_id ? " · ایتا: " + expert.eitaa_id : ""}
                    </p>
                    <p className={`mt-2 text-xs font-bold ${expert.public_contact_approved ? "text-[#17794F]" : "text-[#C34D32]"}`}>
                      {expert.public_contact_approved ? "رضایت انتشار ثبت شده" : "رضایت انتشار ثبت نشده"}
                    </p>
                  </div>
                  <button
                    disabled={!expert.public_contact_approved || busyRow === expert.id}
                    onClick={() => void toggleContact(expert)}
                    className="rounded-xl bg-[#17794F] px-4 py-2.5 text-xs font-bold text-white disabled:cursor-not-allowed disabled:bg-[#818169]"
                  >
                    {busyRow === expert.id ? "در حال ذخیره…" : published ? "توقف انتشار" : "انتشار اطلاعات تماس"}
                  </button>
                </article>
              );
            })}
            {!loading && experts.length === 0 && (
              <EmptyState title="کارشناس پیگیری فعالی وجود ندارد" description="کارشناسان فعال پس از ثبت اطلاعات پروفایل در این فهرست ظاهر می‌شوند." />
            )}
          </div>
        </section>
      </div>
    </main>
  );
}
