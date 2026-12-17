"use client";

import { useAlertMessages } from "@/components/system-alerts";
import Image from "next/image";
import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Bell, BriefcaseBusiness, CalendarDays, Check, ChevronDown, LogOut,
  Mail, MessageCircleMore, RefreshCw, Settings, ShieldCheck, UserRound, X,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import CopyButton from "@/components/copy-button";
import { Progress } from "@/components/ui/progress";
import { PhoneInput } from "@/components/ui/phone-input";
import { isIranMobile, normalizeIranMobile } from "@/lib/persian";

type Profile = {
  username: string;
  full_name: string;
  avatar_path: string | null;
  phone: string | null;
  internal_extension: string | null;
  eitaa_id: string | null;
  public_contact_approved: boolean;
};
type UsernameHistory = { id: string; old_username: string; new_username: string; changed_at: string };
type AppRole = "director_general" | "responsible_expert" | "followup_expert";

const roleLabels: Record<AppRole, string> = {
  director_general: "مدیرکل",
  responsible_expert: "کارشناس مسئول",
  followup_expert: "کارشناس پیگیری",
};

function formatPersianDate(value?: string | null) {
  if (!value) return "ثبت نشده";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "ثبت نشده";
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: "Asia/Tehran",
  }).format(date);
}

type AvatarUploadOptions = {
  bucket: string;
  path: string;
  file: File;
  accessToken: string;
  onProgress: (percentage: number) => void;
};

function uploadFileWithProgress({
  bucket,
  path,
  file,
  accessToken,
  onProgress,
}: AvatarUploadOptions): Promise<void> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !publishableKey) {
    return Promise.reject(new Error("تنظیمات اتصال به فضای ذخیره‌سازی کامل نیست."));
  }

  return new Promise((resolve, reject) => {
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const endpoint = `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/${encodeURIComponent(bucket)}/${encodedPath}`;
    const request = new XMLHttpRequest();
    request.open("POST", endpoint);
    request.timeout = 120000;
    request.setRequestHeader("apikey", publishableKey);
    request.setRequestHeader("Authorization", `Bearer ${accessToken}`);
    request.setRequestHeader("Content-Type", file.type || "application/octet-stream");
    request.setRequestHeader("x-upsert", "false");

    request.upload.addEventListener("progress", (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
      }
    });

    request.addEventListener("load", () => {
      if (request.status >= 200 && request.status < 300) {
        onProgress(100);
        resolve();
        return;
      }

      let message = `بارگذاری تصویر با خطای ${request.status} انجام نشد.`;
      try {
        const response = JSON.parse(request.responseText) as { message?: string; error?: string };
        message = response.message || response.error || message;
      } catch {
        // Keep the readable fallback when the storage response is not JSON.
      }
      reject(new Error(message));
    });

    request.addEventListener("error", () => {
      reject(new Error("ارتباط با فضای ذخیره‌سازی برقرار نشد."));
    });
    request.addEventListener("timeout", () => {
      reject(new Error("زمان بارگذاری تصویر به پایان رسید. دوباره تلاش کنید."));
    });
    request.send(file);
  });
}

export default function ProfilePage() {
  const router = useRouter();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [extension, setExtension] = useState("");
  const [eitaa, setEitaa] = useState("");
  const [publicApproved, setPublicApproved] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [removeAvatar, setRemoveAvatar] = useState(false);
  const [busy, setBusy] = useState(false);
  const [avatarUploadProgress, setAvatarUploadProgress] = useState(0);
  const [avatarProgressVisible, setAvatarProgressVisible] = useState(false);
  const { setError, setMessage } = useAlertMessages();
  const [baleConnected, setBaleConnected] = useState(false);
  const [baleStatusLoaded, setBaleStatusLoaded] = useState(false);
  const [baleDisconnectConfirmOpen, setBaleDisconnectConfirmOpen] = useState(false);
  const [baleCode, setBaleCode] = useState("");
  const [baleBusy, setBaleBusy] = useState(false);
  const [usernameInput, setUsernameInput] = useState("");
  const [usernameHistory, setUsernameHistory] = useState<UsernameHistory[]>([]);
  const [usernameBusy, setUsernameBusy] = useState(false);
  const [profilePanel, setProfilePanel] = useState<"personal" | "settings" | null>(null);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [email, setEmail] = useState("");
  const [roleLabel, setRoleLabel] = useState("عضو سامانه");
  const [createdAt, setCreatedAt] = useState("");
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);

  useEffect(() => {
    const supabase = createClient();
    let alive = true;
    let realtimeChannel: ReturnType<typeof supabase.channel> | null = null;
    let unreadChannel: ReturnType<typeof supabase.channel> | null = null;

    const refreshBaleConnection = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || !alive) return;
      const { data } = await supabase.from("messenger_connections")
        .select("is_verified,chat_id")
        .eq("user_id", user.id)
        .eq("provider", "bale")
        .maybeSingle();
      if (alive) {
        setBaleConnected(Boolean(data?.is_verified && data?.chat_id));
        setBaleStatusLoaded(true);
      }
    };

    const refreshUnreadCounts = async () => {
      const [notificationResult, chatResult] = await Promise.all([
        supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
        supabase.rpc("get_unread_chat_count"),
      ]);
      if (!alive) return;
      if (!notificationResult.error) setUnreadNotifications(notificationResult.count ?? 0);
      if (!chatResult.error) {
        const count = Number(chatResult.data ?? 0);
        setUnreadMessages(Number.isFinite(count) ? count : 0);
      }
    };

    const onWindowFocus = () => {
      void refreshBaleConnection();
      void refreshUnreadCounts();
    };
    window.addEventListener("focus", onWindowFocus);
    window.addEventListener("unread-indicators-refresh", refreshUnreadCounts);

    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        router.replace("/login");
        return;
      }

      setEmail(user.email || "");
      setCreatedAt(user.created_at || "");

      realtimeChannel = supabase.channel("bale-connection-" + user.id)
        .on("postgres_changes", {
          event: "*",
          schema: "public",
          table: "messenger_connections",
          filter: "user_id=eq." + user.id,
        }, (payload) => {
          const row = payload.new as { is_verified?: boolean; chat_id?: string | null };
          setBaleConnected(Boolean(row?.is_verified && row?.chat_id));
          setBaleStatusLoaded(true);
          if (!row?.is_verified || !row?.chat_id) setBaleCode("");
        })
        .subscribe();

      unreadChannel = supabase.channel("profile-unread-indicators-" + user.id)
        .on("postgres_changes", {
          event: "*",
          schema: "public",
          table: "notifications",
          filter: "user_id=eq." + user.id,
        }, () => void refreshUnreadCounts())
        .on("postgres_changes", {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
        }, (payload) => {
          const senderId = (payload.new as { sender_id?: string }).sender_id;
          if (senderId !== user.id) void refreshUnreadCounts();
        })
        .on("postgres_changes", {
          event: "UPDATE",
          schema: "public",
          table: "chat_conversation_members",
        }, () => void refreshUnreadCounts())
        .subscribe();

      const [{ data, error: profileError }, { data: roles }] = await Promise.all([
        supabase.from("profiles")
          .select("username,full_name,avatar_path,phone,internal_extension,eitaa_id,public_contact_approved")
          .eq("id", user.id)
          .single(),
        supabase.from("user_roles")
          .select("role")
          .eq("user_id", user.id)
          .eq("is_active", true)
          .limit(1),
      ]);

      if (profileError) {
        setError("اطلاعات پروفایل دریافت نشد.");
        return;
      }
      if (!alive) return;

      const p = data as Profile;
      const role = roles?.[0]?.role as AppRole | undefined;
      setRoleLabel(role && roleLabels[role] ? roleLabels[role] : "عضو سامانه");
      setProfile(p);
      setUsernameInput(p.username);
      setFullName(p.full_name);
      setPhone(normalizeIranMobile(p.phone || ""));
      setExtension(p.internal_extension || "");
      setEitaa(p.eitaa_id || "");
      setPublicApproved(p.public_contact_approved);

      const [{ data: connection }, { data: history }] = await Promise.all([
        supabase.from("messenger_connections")
          .select("is_verified,chat_id")
          .eq("user_id", user.id)
          .eq("provider", "bale")
          .maybeSingle(),
        supabase.from("username_history")
          .select("id,old_username,new_username,changed_at")
          .eq("user_id", user.id)
          .order("changed_at", { ascending: false })
          .limit(10),
      ]);
      if (!alive) return;
      setBaleConnected(Boolean(connection?.is_verified && connection?.chat_id));
      setBaleStatusLoaded(true);
      setUsernameHistory((history || []) as UsernameHistory[]);

      if (p.avatar_path) {
        const { data: signed } = await supabase.storage.from("profile-images").createSignedUrl(p.avatar_path, 3600);
        if (alive && signed?.signedUrl) setAvatarUrl(signed.signedUrl);
      }
      void refreshUnreadCounts();
    })();

    return () => {
      alive = false;
      window.removeEventListener("focus", onWindowFocus);
      window.removeEventListener("unread-indicators-refresh", refreshUnreadCounts);
      if (realtimeChannel) void supabase.removeChannel(realtimeChannel);
      if (unreadChannel) void supabase.removeChannel(unreadChannel);
    };
  }, [router, setError]);

  async function changeUsername() {
    if (!profile) return;
    const next = usernameInput.trim().toLowerCase();
    if (!/^[a-z0-9_.-]{3,40}$/.test(next)) {
      setError("نام کاربری باید ۳ تا ۴۰ نویسه و شامل حروف انگلیسی، عدد، نقطه، خط تیره یا زیرخط باشد.");
      return;
    }
    if (next === profile.username) {
      setMessage("نام کاربری تغییری نکرده است.");
      return;
    }
    setUsernameBusy(true);
    setError("");
    setMessage("");
    const { data, error: invokeError } = await createClient().functions.invoke("change-username", { body: { new_username: next } });
    if (invokeError || !data?.ok) {
      setError(data?.error || "تغییر نام کاربری انجام نشد.");
      setUsernameBusy(false);
      return;
    }
    setProfile({ ...profile, username: data.username });
    setUsernameInput(data.username);
    const { data: history } = await createClient().from("username_history")
      .select("id,old_username,new_username,changed_at")
      .eq("user_id", (await createClient().auth.getUser()).data.user?.id || "")
      .order("changed_at", { ascending: false })
      .limit(10);
    setUsernameHistory((history || []) as UsernameHistory[]);
    setMessage("نام کاربری تغییر کرد. از این پس با نام جدید وارد سامانه شوید.");
    setUsernameBusy(false);
  }

  async function requestBaleCode() {
    setBaleBusy(true);
    setError("");
    setMessage("");
    setBaleCode("");
    const { data, error: invokeError } = await createClient().functions.invoke("bale-account", { body: { action: "request_link" } });
    if (invokeError || !data?.code) {
      setError(data?.error === "verification_rate_limited"
        ? "به‌دلیل درخواست‌های مکرر، فعلاً امکان دریافت کد تازه وجود ندارد."
        : "دریافت کد اتصال بله انجام نشد. تنظیمات تابع و اتصال حساب را بررسی کنید.");
    } else {
      setBaleCode(String(data.code));
      setMessage("کد اتصال صادر شد. ربات را در بله باز کنید، Start را بزنید و کد را در همان گفتگو ارسال کنید. کد ده دقیقه اعتبار دارد.");
    }
    setBaleBusy(false);
  }

  async function refreshBaleConnection() {
    setBaleBusy(true);
    const { data: { user } } = await createClient().auth.getUser();
    if (user) {
      const { data } = await createClient().from("messenger_connections")
        .select("is_verified,chat_id")
        .eq("user_id", user.id)
        .eq("provider", "bale")
        .maybeSingle();
      setBaleConnected(Boolean(data?.is_verified && data?.chat_id));
    }
    setBaleBusy(false);
  }

  async function disconnectBale() {
    setBaleBusy(true);
    setError("");
    setMessage("");
    const { data, error: invokeError } = await createClient().functions.invoke("bale-account", { body: { action: "disconnect" } });
    if (invokeError || !data?.ok) {
      setError(data?.error || "قطع اتصال بله انجام نشد.");
      setBaleBusy(false);
      return;
    }
    setBaleConnected(false);
    setBaleCode("");
    setBaleDisconnectConfirmOpen(false);
    setMessage("اتصال حساب بله با موفقیت قطع شد. اعلان‌های جدید به بله ارسال نخواهند شد.");
    setBaleBusy(false);
  }

  async function save(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!profile) return;
    const normalizedPhone = normalizeIranMobile(phone);
    if (normalizedPhone && !isIranMobile(normalizedPhone)) {
      setError("شماره موبایل باید با ۹ شروع شود و ۱۰ رقم داشته باشد.");
      return;
    }
    if (file && (!["image/jpeg", "image/png", "image/webp"].includes(file.type) || file.size > 5 * 1024 * 1024)) {
      setError("تصویر باید JPEG، PNG یا WebP و حداکثر ۵ مگابایت باشد.");
      return;
    }
    setBusy(true);
    setError("");
    setMessage("");
    setAvatarProgressVisible(false);
    setAvatarUploadProgress(0);
    const supabase = createClient();
    const [{ data: { user } }, { data: { session } }] = await Promise.all([
      supabase.auth.getUser(),
      supabase.auth.getSession(),
    ]);
    if (!user || !session?.access_token) {
      setBusy(false);
      router.replace("/login");
      return;
    }

    let avatarPath = removeAvatar ? null : profile.avatar_path;
    let uploadedAvatarPath: string | null = null;
    if (file) {
      const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
      const path = user.id + "/avatar-" + Date.now() + "." + ext;
      setAvatarProgressVisible(true);
      try {
        await uploadFileWithProgress({
          bucket: "profile-images",
          path,
          file,
          accessToken: session.access_token,
          onProgress: setAvatarUploadProgress,
        });
        avatarPath = path;
        uploadedAvatarPath = path;
      } catch (uploadError) {
        setError("بارگذاری تصویر انجام نشد: " + (uploadError instanceof Error ? uploadError.message : "خطای نامشخص"));
        setAvatarProgressVisible(false);
        setBusy(false);
        return;
      }
    }

    const { error: updateError } = await supabase.from("profiles").update({
      full_name: fullName.trim(),
      phone: normalizedPhone || null,
      internal_extension: extension.trim() || null,
      eitaa_id: eitaa.trim() || null,
      public_contact_approved: publicApproved,
      avatar_path: avatarPath,
    }).eq("id", user.id);

    if (updateError) {
      if (uploadedAvatarPath) {
        await supabase.storage.from("profile-images").remove([uploadedAvatarPath]);
      }
      setError("ذخیره پروفایل انجام نشد: " + updateError.message);
      setAvatarProgressVisible(false);
      setBusy(false);
      return;
    }
    if (file && profile.avatar_path) await supabase.storage.from("profile-images").remove([profile.avatar_path]);
    const { data: signed } = avatarPath
      ? await supabase.storage.from("profile-images").createSignedUrl(avatarPath, 3600)
      : { data: null };
    setAvatarUrl(signed?.signedUrl || "");
    setPhone(normalizedPhone);
    setProfile({
      ...profile,
      full_name: fullName.trim(),
      phone: normalizedPhone || null,
      internal_extension: extension.trim() || null,
      eitaa_id: eitaa.trim() || null,
      public_contact_approved: publicApproved,
      avatar_path: avatarPath,
    });
    if (removeAvatar && profile.avatar_path) await supabase.storage.from("profile-images").remove([profile.avatar_path]);
    setFile(null);
    setRemoveAvatar(false);
    setAvatarProgressVisible(false);
    setAvatarUploadProgress(0);
    setMessage("اطلاعات پروفایل ذخیره شد.");
    setBusy(false);
  }

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    const { error } = await createClient().auth.signOut();
    if (error) {
      setError(error.message || "خروج از حساب انجام نشد.");
      setLoggingOut(false);
      setLogoutConfirmOpen(false);
      return;
    }
    setLogoutConfirmOpen(false);
    router.replace("/");
    router.refresh();
  }

  const formattedCreatedAt = formatPersianDate(createdAt);

  return (
    <main dir="rtl" className="min-h-screen bg-[#F7FAF7] px-3 py-5 text-[#1A3637] sm:px-6 sm:py-8">
      <div className="mx-auto max-w-6xl">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <button type="button" onClick={() => router.push("/dashboard")} className="mb-3 inline-flex min-h-10 items-center gap-2 rounded-xl px-3 py-2 text-xs font-bold text-[#187A4F] transition hover:bg-[#EAF3ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]"><span aria-hidden="true">←</span> بازگشت به داشبورد</button>
            <p className="text-xs font-bold tracking-wide text-[#187A4F]">حساب کاربری و هویت سازمانی</p>
            <h1 className="mt-1 text-2xl font-black tracking-tight sm:text-3xl">پروفایل من</h1>
            <p className="mt-2 text-sm leading-6 text-[#718078]">اطلاعات هویتی، راه‌های ارتباطی و تنظیمات حساب خود را مدیریت کنید.</p>
          </div>
          <div className="inline-flex items-center gap-2 rounded-full border border-[#187A4F]/15 bg-white px-3 py-2 text-xs font-bold text-[#187A4F] shadow-sm"><ShieldCheck size={16}/> حساب کاربری کارا</div>
        </div>

        <section className="relative overflow-hidden rounded-[30px] border border-[#D7DDD7] bg-white shadow-[0_14px_35px_rgba(26,54,55,0.10)]">
          <div className="h-2.5 bg-[#07584E]" />
          <div className="relative isolate min-h-[190px] overflow-hidden bg-[#FFF0EA] px-4 py-5 sm:min-h-[210px] sm:px-7 sm:py-6">
            <svg aria-hidden="true" viewBox="0 0 1000 260" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
              <defs>
                <linearGradient id="profile-wave-ribbon" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#F4B8A7" stopOpacity=".48" />
                  <stop offset="30%" stopColor="#F7D1C6" stopOpacity=".52" />
                  <stop offset="66%" stopColor="#F9DFD7" stopOpacity=".34" />
                  <stop offset="100%" stopColor="#FFF0EA" stopOpacity=".015" />
                </linearGradient>
                <linearGradient id="profile-wave-lower" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#F3B39F" stopOpacity=".52" />
                  <stop offset="42%" stopColor="#F7CFC2" stopOpacity=".42" />
                  <stop offset="76%" stopColor="#F9DCD3" stopOpacity=".22" />
                  <stop offset="100%" stopColor="#FFF0EA" stopOpacity=".01" />
                </linearGradient>
                <linearGradient id="profile-wave-edge" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#EFA58F" stopOpacity=".42" />
                  <stop offset="50%" stopColor="#F3BDAE" stopOpacity=".28" />
                  <stop offset="100%" stopColor="#F3BDAE" stopOpacity="0" />
                </linearGradient>
                <filter id="profile-wave-soft-blur" x="-12%" y="-22%" width="124%" height="144%">
                  <feGaussianBlur stdDeviation="8" />
                </filter>
              </defs>
              <path d="M-34 165 C88 192 158 183 253 119 C337 63 405 8 493 13 C560 17 595 53 664 68 C588 57 550 70 492 111 C395 180 331 223 239 223 C143 222 67 194 -34 179Z" fill="url(#profile-wave-ribbon)" filter="url(#profile-wave-soft-blur)" />
              <path d="M-34 187 C75 223 151 239 238 222 C342 202 379 153 477 147 C588 140 642 197 745 183 C849 169 927 166 1034 190 L1034 226 C925 204 850 211 750 225 C642 241 588 196 489 197 C397 198 359 244 249 250 C151 256 73 229 -34 211Z" fill="url(#profile-wave-lower)" filter="url(#profile-wave-soft-blur)" />
              <path d="M-34 190 C77 227 154 239 244 220 C345 199 380 158 478 152 C587 146 641 201 746 188 C850 175 932 174 1034 197" fill="none" stroke="url(#profile-wave-edge)" strokeWidth="7" filter="url(#profile-wave-soft-blur)" />
              <path d="M-34 190 C77 227 154 239 244 220 C345 199 380 158 478 152 C587 146 641 201 746 188 C850 175 932 174 1034 197" fill="none" stroke="url(#profile-wave-edge)" strokeWidth="2.3" />
            </svg>
            <div className="relative z-10 flex min-h-[148px] flex-col items-center justify-center gap-4 sm:min-h-[164px] sm:flex-row sm:items-center sm:justify-between sm:gap-5">
              <div className="flex min-w-0 flex-row items-center gap-3 sm:gap-5">
                <div className="relative h-24 w-24 shrink-0 rounded-full border-[4px] border-white bg-white p-1 shadow-[0_0_0_3px_#16836A] sm:h-32 sm:w-32">
                  <div className="relative h-full w-full overflow-hidden rounded-full bg-[#E4E8E8]">
                    {avatarUrl ? <Image src={avatarUrl} alt={"تصویر پروفایل " + (fullName || "کاربر")} fill unoptimized sizes="160px" className="object-cover" /> : <span className="flex h-full w-full items-center justify-center text-4xl font-black text-[#176B59]">{fullName.slice(0, 1) || "؟"}</span>}
                  </div>
                  {baleConnected && <span className="absolute bottom-0 right-0 flex h-9 w-9 items-center justify-center rounded-full border-[4px] border-white bg-[#19B45B] text-white shadow-sm sm:h-10 sm:w-10" title="متصل به بله"><Check size={21} strokeWidth={3.5} /></span>}
                </div>
                <div className="min-w-0 text-right">
                  <p className="text-xs font-bold text-[#9A5E50]">پروفایل سازمانی</p>
                  <h2 className="mt-1 break-words text-2xl font-black leading-tight text-[#1A3637] sm:text-3xl">{fullName || "کاربر سامانه"}</h2>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-[#6B7280]">
                    <span className="font-semibold text-[#1A3637]">{roleLabel}</span><span className="text-[#D7A99D]">•</span><span dir="ltr">@{profile?.username || "…"}</span>
                  </div>
                  <div className={"mt-3 inline-flex min-h-10 items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold " + (baleConnected ? "border-[#B8DEC7] bg-[#E8F3EC] text-[#17794F]" : "border-[#F0D2C7] bg-[#FFF2ED] text-[#B65B42]")} aria-live="polite">
                    <span className={"flex h-6 w-6 items-center justify-center rounded-full " + (baleConnected ? "bg-[#17794F] text-white" : "bg-[#F5D9CE] text-[#B65B42]")}>
                      {!baleStatusLoaded ? <RefreshCw size={13} className="animate-spin"/> : baleConnected ? <Check size={14} strokeWidth={3}/> : <span className="h-2 w-2 rounded-full bg-current"/>}
                    </span>
                    {!baleStatusLoaded ? "در حال بررسی اتصال…" : baleConnected ? "حساب بله متصل است" : "حساب بله متصل نیست"}
                  </div>
                </div>
              </div>
              <button type="button" onClick={() => setProfilePanel((panel) => panel === "personal" ? null : "personal")} aria-expanded={profilePanel === "personal"} aria-controls="profile-settings-panel" className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#187A4F] px-5 py-3 text-sm font-black text-white shadow-sm transition hover:bg-[#126641] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2">{profilePanel === "personal" ? "بستن ویرایش" : "ویرایش پروفایل"} <ChevronDown size={16} className={"transition-transform " + (profilePanel === "personal" ? "rotate-180" : "")}/></button>
            </div>
          </div>
          <div className="grid gap-3 bg-[#FBFDFC] p-4 sm:grid-cols-3 sm:p-5">
            <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-[#1A3637]/[0.07] bg-white p-4"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#187A4F]"><Mail size={21}/></span><div className="min-w-0"><p className="text-xs font-semibold text-[#87938B]">ایمیل حساب</p><p className="mt-1 break-all text-sm font-bold text-[#1A3637]" dir="ltr">{email || "ثبت نشده"}</p></div></div>
            <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-[#1A3637]/[0.07] bg-white p-4"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#187A4F]"><BriefcaseBusiness size={21}/></span><div className="min-w-0"><p className="text-xs font-semibold text-[#87938B]">سمت سازمانی</p><p className="mt-1 text-sm font-black text-[#1A3637]">{roleLabel}</p></div></div>
            <div className="flex min-w-0 items-center gap-3 rounded-2xl border border-[#1A3637]/[0.07] bg-white p-4"><span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#187A4F]"><CalendarDays size={21}/></span><div className="min-w-0"><p className="text-xs font-semibold text-[#87938B]">تاریخ عضویت</p><p className="mt-1 text-sm font-black text-[#1A3637]" dir="ltr">{formattedCreatedAt}</p></div></div>
          </div>
          <div className="grid grid-cols-2 gap-2 border-t border-[#1A3637]/[0.07] bg-white p-4 sm:grid-cols-4 sm:gap-3 sm:px-5">
            <button type="button" onClick={() => router.push("/dashboard/notifications")} className="relative inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#EAF3ED] px-3 py-3 text-sm font-bold text-[#187A4F] transition hover:bg-[#DDEFE3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]"><Bell size={19}/> اعلان‌ها{unreadNotifications > 0 && <span className="absolute left-2 top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#E8604C] px-1 text-[10px] font-black text-white">{Math.min(unreadNotifications,99).toLocaleString("fa-IR")}</span>}</button>
            <button type="button" onClick={() => router.push("/dashboard/chat")} className="relative inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#EAF3ED] px-3 py-3 text-sm font-bold text-[#187A4F] transition hover:bg-[#DDEFE3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]"><MessageCircleMore size={19}/> گفت‌وگو{unreadMessages > 0 && <span className="absolute left-2 top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[#E8604C] px-1 text-[10px] font-black text-white">{Math.min(unreadMessages,99).toLocaleString("fa-IR")}</span>}</button>
            <button type="button" onClick={() => setProfilePanel((panel) => panel === "settings" ? null : "settings")} aria-expanded={profilePanel === "settings"} aria-controls="profile-settings-panel" className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[#187A4F]/20 bg-white px-3 py-3 text-sm font-bold text-[#187A4F] transition hover:bg-[#F4F9F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]"><Settings size={19}/> تنظیمات</button>
            <button type="button" onClick={() => setLogoutConfirmOpen(true)} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#FFF0EC] px-3 py-3 text-sm font-bold text-[#B94E3A] transition hover:bg-[#FCE3DC] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8604C]"><LogOut size={19}/> خروج از حساب</button>
          </div>
        </section>

        {profilePanel && (
          <section id="profile-settings-panel" className="mt-6 space-y-5 rounded-[28px] border border-[#DDE5DE] bg-[#F5F8F5] p-3 shadow-[0_12px_35px_rgba(26,54,55,0.06)] sm:p-6">
            <div className="flex items-center justify-between gap-3 border-b border-[#DDE5DE] pb-4">
              <div><p className="text-xs font-bold text-[#17794F]">مدیریت حساب</p><h2 className="mt-1 text-xl font-black text-[#1A3637]">تنظیمات پروفایل</h2><p className="mt-1 text-xs leading-6 text-[#6B7280]">اطلاعات شخصی، نام کاربری و اتصال بله را از این بخش مدیریت کنید.</p></div>
              <button type="button" onClick={() => setProfilePanel(null)} aria-label="بستن تنظیمات" className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#1A3637]/10 bg-white text-[#1A3637] hover:bg-[#EEF4EF]"><X size={19} /></button>
            </div>

            {profilePanel === "personal" && <form onSubmit={save} className="space-y-5">
              <section className="rounded-[22px] border border-[#DDE5DE] bg-white p-4 shadow-[0_5px_18px_rgba(26,54,55,0.04)] sm:p-6">
                <div className="mb-5 flex items-start gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EDEFE2] text-[#17794F]"><UserRound size={20} /></span>
                  <div><h3 className="text-base font-black text-[#1A3637]">اطلاعات شخصی</h3><p className="mt-1 text-xs leading-6 text-[#6B7280]">اطلاعات هویتی و راه‌های ارتباطی حساب خود را ویرایش کنید.</p></div>
                </div>
                <div className="mb-5 flex flex-col gap-4 rounded-2xl border border-[#DDE5DE] bg-[#F8FAF8] p-4 sm:flex-row sm:items-center">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#EDEFE2] text-lg font-black text-[#17794F]">{avatarUrl ? <Image src={avatarUrl} alt="تصویر فعلی پروفایل" width={48} height={48} unoptimized className="h-full w-full object-cover" /> : fullName.slice(0, 1) || "؟"}</div>
                    <div className="min-w-0"><p className="text-sm font-bold text-[#1A3637]">تصویر پروفایل</p><p className="mt-1 text-[11px] leading-5 text-[#6B7280]">JPG، PNG یا WebP؛ حداکثر ۵ مگابایت</p></div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex cursor-pointer items-center justify-center rounded-xl bg-[#17794F] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#126641] focus-within:ring-2 focus-within:ring-[#17794F] focus-within:ring-offset-2">{file ? "انتخاب تصویر دیگر" : "بارگذاری تصویر"}<input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={(e) => { setFile(e.target.files?.[0] || null); setRemoveAvatar(false); setAvatarProgressVisible(false); setAvatarUploadProgress(0); }} className="sr-only" /></label>
                    {profile?.avatar_path && <button type="button" disabled={busy} onClick={() => { setFile(null); setRemoveAvatar(true); setAvatarUrl(""); setAvatarProgressVisible(false); setAvatarUploadProgress(0); }} className="rounded-xl border border-[#C34D32]/25 px-3 py-2.5 text-xs font-bold text-[#B8442D] transition hover:bg-[#FFF5F1] disabled:opacity-50">حذف تصویر</button>}
                    {file && <span className="max-w-[170px] truncate text-[11px] text-[#17794F]">{file.name}</span>}
                    {avatarProgressVisible && file && (
                      <div className="basis-full w-full pt-1">
                        <Progress
                          value={avatarUploadProgress}
                          label={avatarUploadProgress >= 100 ? "تصویر بارگذاری شد؛ در حال ذخیره اطلاعات" : "در حال بارگذاری تصویر"}
                          showValue
                          size="md"
                        />
                      </div>
                    )}
                  </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
                  <label className="block text-sm font-bold text-[#263F3D] sm:col-span-2">نام و نام خانوادگی<input required minLength={3} maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" className="mt-2 min-h-12 w-full rounded-xl border border-[#D5DED7] bg-[#FCFDFC] px-4 py-3 text-sm font-normal text-[#1A3637] outline-none transition placeholder:text-[#9AA39B] hover:border-[#8DAE98] focus:border-[#17794F] focus:bg-white focus:ring-4 focus:ring-[#17794F]/10" /></label>
                  <label className="block text-sm font-bold text-[#263F3D]">شماره تماس<PhoneInput value={phone} onChange={(digits) => setPhone(digits)} className="mt-2" /></label>
                  <label className="block text-sm font-bold text-[#263F3D]">شماره داخلی<input value={extension} onChange={(e) => setExtension(e.target.value)} placeholder="شماره داخلی سازمانی" className="mt-2 min-h-12 w-full rounded-xl border border-[#D5DED7] bg-[#FCFDFC] px-4 py-3 text-sm font-normal text-[#1A3637] outline-none transition hover:border-[#8DAE98] focus:border-[#17794F] focus:bg-white focus:ring-4 focus:ring-[#17794F]/10" dir="ltr" /></label>
                  <label className="block text-sm font-bold text-[#263F3D] sm:col-span-2">شناسه ایتا<input value={eitaa} onChange={(e) => setEitaa(e.target.value)} placeholder="شناسه کاربری ایتا (در صورت وجود)" className="mt-2 min-h-12 w-full rounded-xl border border-[#D5DED7] bg-[#FCFDFC] px-4 py-3 text-sm font-normal text-[#1A3637] outline-none transition hover:border-[#8DAE98] focus:border-[#17794F] focus:bg-white focus:ring-4 focus:ring-[#17794F]/10" dir="ltr" /></label>
                </div>
                <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-2xl border border-[#D9E7D9] bg-[#F7FAF5] p-4 text-sm leading-7 transition hover:border-[#17794F]/40">
                  <input type="checkbox" checked={publicApproved} onChange={(e) => setPublicApproved(e.target.checked)} className="mt-1 h-4 w-4 shrink-0 accent-[#17794F]" />
                  <span><b className="text-[#1A3637]">رضایت به انتشار اطلاعات تماس در صفحه عمومی</b><span className="mt-1 block text-xs leading-6 text-[#6B7280]">با فعال‌کردن این گزینه، به مدیرکل اجازه می‌دهید اطلاعات تماس ثبت‌شده شما را برای انتشار عمومی انتخاب کند. لغو این رضایت، انتشار عمومی را خودکار متوقف می‌کند.</span></span>
                </label>
                <div className="mt-5 flex justify-end border-t border-[#1A3637]/10 pt-4">
                  <button disabled={busy} className="inline-flex min-w-40 items-center justify-center gap-2 rounded-xl bg-[#17794F] px-6 py-3 text-sm font-bold text-white shadow-sm transition hover:bg-[#126641] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#17794F]/20 disabled:cursor-not-allowed disabled:opacity-50">{busy ? "در حال ذخیره…" : "ذخیره اطلاعات پروفایل"}</button>
                </div>
              </section>
            </form>}

            {profilePanel === "settings" && <>
            <section className="rounded-[22px] border border-[#DDE5DE] bg-white p-4 shadow-[0_5px_18px_rgba(26,54,55,0.04)] sm:p-6">
              <div className="flex items-start gap-3"><span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#EEF2F5] text-[#397C8A]"><UserRound size={20} /></span><div><h3 className="text-base font-black text-[#1A3637]">نام کاربری و سوابق تغییر</h3><p className="mt-1 text-xs leading-6 text-[#6B7280]">نام کاربری شناسه ورود شماست؛ پس از تغییر، برای ورودهای بعدی از نام جدید استفاده کنید.</p></div></div>
              <div className="mt-4 flex flex-col gap-3 sm:flex-row"><label className="min-w-0 flex-1"><span className="mb-2 block text-xs font-bold text-[#263F3D]">نام کاربری</span><input aria-label="نام کاربری" required minLength={3} maxLength={40} value={usernameInput} onChange={(e) => setUsernameInput(e.target.value.toLowerCase())} dir="ltr" autoComplete="username" className="w-full rounded-xl border border-[#1A3637]/15 px-4 py-3 text-left text-sm outline-none transition focus:border-[#17794F] focus:ring-4 focus:ring-[#17794F]/10" /></label><button type="button" disabled={usernameBusy || !profile} onClick={() => void changeUsername()} className="self-end rounded-xl bg-[#1A3637] px-5 py-3 text-xs font-bold text-white transition hover:bg-[#294C4A] disabled:opacity-50">{usernameBusy ? "در حال تغییر…" : "ثبت نام کاربری جدید"}</button></div>
              {usernameHistory.length > 0 && <div className="mt-5 border-t border-[#1A3637]/10 pt-4"><h4 className="text-sm font-bold text-[#1A3637]">سوابق تغییر نام کاربری</h4><div className="mt-3 space-y-2">{usernameHistory.map((item) => <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[#F5F7F3] px-4 py-3 text-xs"><span dir="ltr" className="font-semibold text-[#1A3637]">{item.old_username} ← {item.new_username}</span><span className="text-[#6B7280]">{new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Tehran" }).format(new Date(item.changed_at))}</span></div>)}</div></div>}
            </section>

            <section className="rounded-2xl border border-[#B8DEC7] bg-[#E8F3EC] p-4 shadow-sm sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-[#17794F] text-white"><ShieldCheck size={21} /></span>
                  <div className="min-w-0">
                    <h3 className="text-base font-black text-[#1A3637]">اتصال حساب بله</h3>
                    <p className="mt-1 max-w-xl text-xs leading-6 text-[#6B7280]">برای دریافت اعلان‌های شخصی و امکان بازیابی رمز، حساب بله خود را به‌صورت امن متصل کنید.</p>
                  </div>
                </div>
                <span className={"inline-flex min-h-9 items-center gap-2 rounded-full border px-3 py-2 text-[11px] font-bold " + (baleConnected ? "border-[#B8DEC7] bg-[#E8F3EC] text-[#17794F]" : "border-[#F0D2C7] bg-[#FFF2ED] text-[#B65B42]")}>
                  <span className={"flex h-6 w-6 items-center justify-center rounded-full " + (baleConnected ? "bg-[#17794F] text-white" : "bg-[#F5D9CE] text-[#B65B42]")}>
                    {!baleStatusLoaded ? <RefreshCw size={13} className="animate-spin" /> : baleConnected ? <Check size={14} strokeWidth={3} /> : <span className="h-2 w-2 rounded-full bg-current" />}
                  </span>
                  {!baleStatusLoaded ? "در حال بررسی…" : baleConnected ? "متصل به بله" : "هنوز متصل نیست"}
                </span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" disabled={baleBusy || baleConnected} onClick={() => void requestBaleCode()} className="min-h-11 rounded-xl bg-[#17794F] px-4 py-3 text-xs font-bold text-white transition hover:bg-[#126641] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#17794F] focus-visible:ring-offset-2 disabled:opacity-50">{baleBusy ? "در حال بررسی…" : "دریافت کد اتصال"}</button>
                <button type="button" disabled={baleBusy} onClick={() => void refreshBaleConnection()} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-[#1A3637]/15 px-4 py-3 text-xs font-bold text-[#1A3637] transition hover:bg-[#F5F7F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#17794F] focus-visible:ring-offset-2 disabled:opacity-50"><RefreshCw size={14} />بررسی وضعیت اتصال</button>
                {baleConnected && <button type="button" disabled={baleBusy} onClick={() => setBaleDisconnectConfirmOpen(true)} className="min-h-11 rounded-xl border border-[#C34D32]/25 bg-[#FFF5F1] px-4 py-3 text-xs font-bold text-[#B8442D] transition hover:bg-[#FDE9E2] disabled:opacity-50">{baleBusy ? "در حال انجام…" : "قطع اتصال بله"}</button>}
              </div>
              {baleCode && <div className="mt-4 rounded-2xl border border-[#E6E8D9] bg-[#FAFBF5] p-4"><p className="text-xs font-bold text-[#6B7280]">کد یک‌بارمصرف اتصال</p><div className="mt-3 flex flex-wrap items-center gap-4" dir="rtl"><CopyButton value={baleCode} /><p dir="ltr" className="text-3xl font-black tracking-[0.35em] text-[#1A3637]">{baleCode}</p></div><p className="mt-3 text-xs leading-6 text-[#6B7280]">ربات: @kara1bot — کد را فقط در گفت‌وگوی ربات ارسال کنید؛ آن را برای هیچ شخص دیگری نفرستید. کد ده دقیقه اعتبار دارد.</p></div>}
            </section>
            </>}
          </section>
        )}

        {baleDisconnectConfirmOpen && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center bg-[#102526]/60 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !baleBusy) setBaleDisconnectConfirmOpen(false); }}>
            <section role="alertdialog" aria-modal="true" aria-labelledby="bale-disconnect-title" aria-describedby="bale-disconnect-description" className="w-full max-w-sm rounded-3xl border border-[#1A3637]/10 bg-white p-6 text-center shadow-2xl" dir="rtl">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF1EC] text-[#C34D32]"><LogOut size={24} /></div>
              <h2 id="bale-disconnect-title" className="mt-4 text-base font-black text-[#1A3637]">قطع اتصال حساب بله</h2>
              <p id="bale-disconnect-description" className="mt-2 text-sm leading-7 text-[#6B7280]">آیا مطمئن هستید که می‌خواهید اتصال حساب بله را قطع کنید؟ پس از قطع اتصال، اعلان‌های سامانه و کدهای بازیابی از طریق بله برای شما ارسال نخواهند شد.</p>
              <div className="mt-6 flex gap-3"><button type="button" disabled={baleBusy} onClick={() => setBaleDisconnectConfirmOpen(false)} className="flex-1 rounded-xl border border-[#1A3637]/15 px-4 py-3 text-xs font-bold text-[#1A3637] transition hover:bg-[#F5F7F3] disabled:opacity-50">انصراف</button><button type="button" disabled={baleBusy} onClick={() => void disconnectBale()} className="flex-1 rounded-xl bg-[#C34D32] px-4 py-3 text-xs font-bold text-white transition hover:bg-[#A83D27] disabled:opacity-60">{baleBusy ? "در حال قطع اتصال…" : "بله، قطع شود"}</button></div>
            </section>
          </div>
        )}

        {logoutConfirmOpen && (
          <div className="fixed inset-0 z-[120] flex items-center justify-center bg-[#102526]/60 p-4 backdrop-blur-sm" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !loggingOut) setLogoutConfirmOpen(false); }}>
            <section role="alertdialog" aria-modal="true" aria-labelledby="profile-logout-title" aria-describedby="profile-logout-description" className="w-full max-w-sm rounded-3xl border border-[#1A3637]/10 bg-white p-6 text-center shadow-2xl" dir="rtl">
              <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FFF1EC] text-[#C34D32]"><LogOut size={24} /></div>
              <h2 id="profile-logout-title" className="mt-4 text-base font-black text-[#1A3637]">خروج از حساب کاربری</h2>
              <p id="profile-logout-description" className="mt-2 text-sm leading-7 text-[#6B7280]">آیا مطمئن هستید که می‌خواهید از سامانه خارج شوید؟</p>
              <div className="mt-6 flex gap-3"><button type="button" disabled={loggingOut} onClick={() => setLogoutConfirmOpen(false)} className="flex-1 rounded-xl border border-[#1A3637]/15 px-4 py-3 text-xs font-bold text-[#1A3637] transition hover:bg-[#F5F7F3] disabled:opacity-50">انصراف</button><button type="button" disabled={loggingOut} onClick={() => void logout()} className="flex-1 rounded-xl bg-[#C34D32] px-4 py-3 text-xs font-bold text-white transition hover:bg-[#A83D27] disabled:opacity-60">{loggingOut ? "در حال خروج…" : "بله، خارج می‌شوم"}</button></div>
            </section>
          </div>
        )}
      </div>
    </main>
  );
}
