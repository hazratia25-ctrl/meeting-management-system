"use client";

import { useAlertMessages } from "@/components/system-alerts";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Activity, Bell, CalendarDays, ClipboardCheck, ClipboardList, FileBarChart2,
  History, LayoutDashboard, LogOut, MessageCircle, Settings2, ShieldCheck,
  UserCircle2, Users, Menu, Moon, Sun,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";

type Role = "director_general" | "responsible_expert" | "followup_expert";
type NavItem = { href: string; label: string; icon: typeof LayoutDashboard; section: string; roles?: Role[] };

const roleLabels: Record<Role, string> = {
  director_general: "مدیرکل",
  responsible_expert: "کارشناس مسئول",
  followup_expert: "کارشناس پیگیری",
};

const navItems: NavItem[] = [
  { href: "/dashboard", label: "نمای کلی", icon: LayoutDashboard, section: "میز کار" },
  { href: "/dashboard/meetings/list", label: "فهرست جلسات", icon: CalendarDays, section: "مدیریت جلسات" },
  { href: "/dashboard/meetings", label: "ثبت درخواست جلسه", icon: ClipboardList, section: "مدیریت جلسات" },
  { href: "/dashboard/reviews", label: "بررسی درخواست جلسات", icon: ShieldCheck, section: "مدیریت جلسات", roles: ["director_general", "responsible_expert"] },
  { href: "/dashboard/my-actions", label: "اقدامات ارجاع‌شده", icon: ClipboardCheck, section: "اقدامات و پیگیری" },
  { href: "/dashboard/action-management", label: "مدیریت اقدامات", icon: Settings2, section: "اقدامات و پیگیری", roles: ["director_general", "responsible_expert"] },
  { href: "/dashboard/action-reviews", label: "بررسی گزارش اقدامات", icon: Activity, section: "اقدامات و پیگیری", roles: ["director_general", "responsible_expert"] },
  { href: "/dashboard/exports", label: "گزارش‌گیری و خروجی", icon: FileBarChart2, section: "اقدامات و پیگیری", roles: ["director_general"] },
  { href: "/dashboard/notifications", label: "اعلان‌ها", icon: Bell, section: "ارتباطات" },
  { href: "/dashboard/chat", label: "گفت‌وگوها", icon: MessageCircle, section: "ارتباطات" },
  { href: "/dashboard/director", label: "مدیریت کاربران", icon: Users, section: "مدیریت سامانه", roles: ["director_general"] },
  { href: "/dashboard/public-info", label: "اطلاعات عمومی", icon: CalendarDays, section: "مدیریت سامانه", roles: ["director_general"] },
  { href: "/dashboard/audit", label: "سوابق نظارتی", icon: History, section: "مدیریت سامانه", roles: ["director_general"] },
  { href: "/dashboard/profile", label: "پروفایل من", icon: UserCircle2, section: "حساب کاربری" },
];


function UnreadPulse({ ringClass = "ring-[#1A3537]" }: { ringClass?: string }) {
  return (
    <span
      className="pointer-events-none absolute -right-1 -top-1 inline-flex h-2.5 w-2.5 items-center justify-center"
      role="img"
      aria-label="مورد خوانده‌نشده"
      title="مورد خوانده‌نشده"
    >
      <span className="unread-pulse-ring absolute h-2 w-2 rounded-full bg-[#F36241]" />
      <span className={`relative h-2 w-2 rounded-full bg-[#F36241] ring-2 ${ringClass}`} />
    </span>
  );
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [userName, setUserName] = useState("کاربر سامانه");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [role, setRole] = useState<Role | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoutConfirmOpen, setLogoutConfirmOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [ready, setReady] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const { setError, setMessage } = useAlertMessages();
  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    setTheme(document.documentElement.dataset.theme === "dark" ? "dark" : "light");
  }, []);

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = nextTheme;
    try { window.localStorage.setItem("kara-theme", nextTheme); } catch { /* Storage may be unavailable in private browsing. */ }
    setTheme(nextTheme);
  }

  const refreshUnreadCounts = useCallback(async () => {
    const [notificationResult, chatResult] = await Promise.all([
      supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
      supabase.rpc("get_unread_chat_count"),
    ]);
    if (!notificationResult.error) setUnreadNotifications(notificationResult.count ?? 0);
    if (!chatResult.error) {
      const count = Number(chatResult.data ?? 0);
      setUnreadMessages(Number.isFinite(count) ? count : 0);
    }
  }, [supabase]);

  useEffect(() => {
    let alive = true;
    let unreadChannel: ReturnType<typeof supabase.channel> | undefined;
    const refresh = () => { void refreshUnreadCounts(); };
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }
      const [{ data: profile }, { data: roles }] = await Promise.all([
        supabase.from("profiles").select("full_name,avatar_path").eq("id", user.id).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", user.id).eq("is_active", true).limit(1),
      ]);
      if (!alive) return;
      if (!roles?.[0]?.role) { setReady(true); return; }

      setUserName(profile?.full_name || "کاربر سامانه");
      if (profile?.avatar_path) {
        const { data: avatar } = await supabase.storage.from("profile-images").createSignedUrl(profile.avatar_path, 3600);
        if (alive && avatar?.signedUrl) setAvatarUrl(avatar.signedUrl);
      }
      setRole(roles[0].role as Role);

      unreadChannel = supabase.channel("unread-indicators-" + user.id)
        .on("postgres_changes", {
          event: "*", schema: "public", table: "notifications", filter: "user_id=eq." + user.id,
        }, refresh)
        .on("postgres_changes", {
          event: "INSERT", schema: "public", table: "chat_messages",
        }, (payload) => {
          const senderId = (payload.new as { sender_id?: string }).sender_id;
          if (senderId !== user.id) refresh();
        })
        .on("postgres_changes", {
          event: "UPDATE", schema: "public", table: "chat_conversation_members",
        }, refresh)
        .subscribe();

      window.addEventListener("unread-indicators-refresh", refresh);
      window.addEventListener("focus", refresh);
      await refreshUnreadCounts();
      if (!alive) return;
      setReady(true);
    })();

    return () => {
      alive = false;
      if (unreadChannel) void supabase.removeChannel(unreadChannel);
      window.removeEventListener("unread-indicators-refresh", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [router, supabase, refreshUnreadCounts]);

  async function logout() {
    if (loggingOut) return;
    setLoggingOut(true);
    const { error } = await supabase.auth.signOut();
    if (error) {
      setLoggingOut(false);
      setLogoutConfirmOpen(false);
      setError(error.message || "خروج از حساب انجام نشد.");
      return;
    }
    setLogoutConfirmOpen(false);
    setMessage("با موفقیت از سامانه خارج شدید.");
    router.replace("/");
    router.refresh();
  }

  const visibleItems = navItems.filter((item) => role && (!item.roles || item.roles.includes(role)));
  const activeNavHref = visibleItems.filter((item) => pathname === item.href || (item.href !== "/dashboard" && pathname.startsWith(item.href + "/"))).sort((a, b) => b.href.length - a.href.length)[0]?.href;
  const activeRole = role ? roleLabels[role] : "در حال بررسی";
  const currentPageLabel = pathname === "/dashboard"
    ? "نمای کلی"
    : pathname.startsWith("/dashboard/meetings/") && pathname !== "/dashboard/meetings/list"
      ? pathname.includes("/reports") ? "گزارش جلسه" : "جزئیات جلسه"
      : visibleItems
          .filter((item) => pathname === item.href || pathname.startsWith(item.href + "/"))
          .sort((a, b) => b.href.length - a.href.length)[0]?.label || "فضای کاربری";

  // Warm the most frequently used role-authorized routes before navigation.
  useEffect(() => {
    if (!role) return;
    const priorityRoutes = [
      "/dashboard",
      "/dashboard/meetings/list",
      "/dashboard/meetings",
      "/dashboard/my-actions",
      "/dashboard/reviews",
      "/dashboard/action-management",
      "/dashboard/notifications",
      "/dashboard/chat",
    ];
    for (const href of priorityRoutes) {
      if (navItems.some((item) => item.href === href && (!item.roles || item.roles.includes(role)))) router.prefetch(href);
    }
  }, [role, router]);

  if (!ready) return <div className="flex min-h-screen items-center justify-center bg-white text-sm text-[#68756D]">در حال آماده‌سازی فضای کاربری…</div>;
  if (!role) return <div className="flex min-h-screen items-center justify-center bg-white p-5"><div className="w-full max-w-md rounded-3xl border border-[#1A3537]/10 bg-white p-8 text-center shadow-lg"><h1 className="text-xl font-black text-[#1A3537]">درخواست عضویت در انتظار تأیید است</h1><p className="mt-3 text-sm leading-7 text-[#68756D]">پس از بررسی درخواست و تعیین نقش توسط مدیرکل، دسترسی به بخش‌های سامانه فعال خواهد شد.</p><button onClick={() => setLogoutConfirmOpen(true)} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-red-700"><LogOut size={17}/> خروج از حساب</button></div></div>;

  return (
    <div className="min-h-screen bg-white text-[#1A3537]" dir="rtl">
      {logoutConfirmOpen && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-[#102526]/55 p-4 backdrop-blur-sm"
          role="presentation"
          onMouseDown={(event) => { if (event.target === event.currentTarget && !loggingOut) setLogoutConfirmOpen(false); }}
        >
          <section role="alertdialog" aria-modal="true" aria-labelledby="logout-dialog-title" aria-describedby="logout-dialog-description" className="w-full max-w-sm rounded-3xl border border-[#1A3637]/10 bg-white p-6 text-center shadow-2xl" dir="rtl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-600"><LogOut size={25} /></div>
            <h2 id="logout-dialog-title" className="mt-4 text-base font-black text-[#1A3637]">خروج از حساب کاربری</h2>
            <p id="logout-dialog-description" className="mt-2 text-sm leading-7 text-[#6B7280]">آیا مطمئن هستید که می‌خواهید از سامانه خارج شوید؟</p>
            <div className="mt-6 flex gap-3">
              <button type="button" disabled={loggingOut} onClick={() => setLogoutConfirmOpen(false)} className="flex-1 rounded-xl border border-[#1A3637]/15 px-4 py-3 text-xs font-bold text-[#1A3637] transition hover:bg-[#F5F7F3] disabled:opacity-50">انصراف</button>
              <button type="button" disabled={loggingOut} onClick={() => void logout()} className="flex-1 rounded-xl bg-red-600 px-4 py-3 text-xs font-bold text-white transition hover:bg-red-700 disabled:opacity-60">{loggingOut ? "در حال خروج…" : "بله، خارج می‌شوم"}</button>
            </div>
          </section>
        </div>
      )}
      {mobileOpen && <button aria-label="بستن منو" className="fixed inset-0 z-40 bg-[#102526]/45 backdrop-blur-[2px] lg:hidden" onClick={() => setMobileOpen(false)} />}
      <aside className={`fixed inset-y-0 right-0 z-50 flex w-[272px] max-w-[85vw] flex-col overflow-hidden border-l border-[#D8E5DC] bg-[#F7FAF7] text-[#193A35] shadow-[0_18px_55px_rgba(26,54,55,0.14)] transition-transform duration-300 motion-reduce:transition-none lg:translate-x-0 ${mobileOpen ? "translate-x-0" : "translate-x-full"}`}>
        <div className="relative overflow-hidden border-b border-[#244D43] bg-gradient-to-br from-[#1A4339] via-[#173B35] to-[#102F2B] px-5 pb-5 pt-5">
          <div aria-hidden="true" className="pointer-events-none absolute -left-8 -top-10 h-32 w-32 rounded-full bg-[#8CC9A5]/[0.13] blur-2xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-10 right-24 h-28 w-28 rounded-full bg-[#F2A18B]/[0.12] blur-2xl" />
          <div className="relative flex items-center gap-3 rounded-2xl border border-white/15 bg-white/[0.10] p-3 shadow-[0_8px_24px_rgba(0,0,0,0.10)] backdrop-blur-sm">
            <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl border border-white/20 bg-white/10">
              {avatarUrl ? <Image src={avatarUrl} alt={`تصویر پروفایل ${userName}`} fill unoptimized sizes="44px" className="object-cover" /> : <span className="flex h-full w-full items-center justify-center text-base font-black text-[#D8F1E1]">{userName.slice(0, 1)}</span>}
              <span className="absolute bottom-0.5 left-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-[#2E9B68]" aria-label="حساب فعال" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-extrabold text-white">{userName}</p>
              <p className="mt-1 truncate text-[11px] font-medium text-[#C6D9CF]">{activeRole}</p>
            </div>
            <span className="shrink-0 rounded-lg border border-[#9DD4B2]/30 bg-[#187A4F] px-2 py-1 text-[9px] font-bold text-white">فعال</span>
          </div>
        </div>

        <nav aria-label="منوی اصلی" className="hide-scrollbar flex-1 space-y-4 overflow-y-auto px-3 py-4">
          {Array.from(new Set(visibleItems.map((item) => item.section))).map((section) => (
            <section key={section}>
              <div className="mb-2 flex items-center gap-2 px-2">
                <span className="h-1.5 w-1.5 rounded-full bg-[#187A4F]" aria-hidden="true" />
                <p className="text-[11px] font-extrabold tracking-wide text-[#75867C]">{section}</p>
                <span className="h-px flex-1 bg-[#E1EAE3]" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                {visibleItems.filter((item) => item.section === section).map((item) => {
                  const active = item.href === "/dashboard" ? pathname === item.href : item.href === activeNavHref;
                  const Icon = item.icon;
                  const unreadCount = item.href === "/dashboard/notifications" ? unreadNotifications : item.href === "/dashboard/chat" ? unreadMessages : 0;
                  return <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)} aria-current={active ? "page" : undefined} className={`group relative flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2.5 text-[12.5px] font-bold outline-none transition-all duration-200 motion-reduce:transition-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2 ${active ? "border-[#187A4F] bg-[#187A4F] text-white shadow-[0_5px_14px_rgba(24,122,79,0.20)]" : "border-transparent text-[#52645B] hover:border-[#DCE8DF] hover:bg-white hover:text-[#173B35]"}`}>
                    <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${active ? "bg-white/15 text-white shadow-sm" : "bg-[#EDF3EE] text-[#648071] group-hover:bg-[#E3F0E7] group-hover:text-[#187A4F]"}`}>
                      <Icon size={16} strokeWidth={1.9} aria-hidden="true"/>
                    </span>
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {unreadCount > 0 && (
                      <span className="inline-flex min-w-[21px] h-[21px] shrink-0 items-center justify-center rounded-full bg-[#F26240] px-1.5 text-[9px] font-black tabular-nums text-white shadow-sm" aria-label={`${unreadCount} مورد خوانده‌نشده`} title={`${unreadCount} مورد خوانده‌نشده`}>
                        {unreadCount > 99 ? "99+" : unreadCount}
                      </span>
                    )}
                    {active && <span className="absolute bottom-2 right-0 top-2 w-[3px] rounded-l-full bg-white" aria-hidden="true" />}
                  </Link>;
                })}
              </div>
            </section>
          ))}
        </nav>

        <div className="border-t border-[#D8E5DC] bg-white p-3">
          <button onClick={() => setLogoutConfirmOpen(true)} className="flex min-h-11 w-full items-center gap-3 rounded-xl border border-[#F2D7CF] bg-[#FFF5F1] px-3 py-2.5 text-[12px] font-extrabold text-[#B94E39] outline-none transition hover:border-[#ECA092] hover:bg-[#FCE9E3] focus-visible:ring-2 focus-visible:ring-[#F26240] focus-visible:ring-offset-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-[#D65B43] shadow-sm"><LogOut size={16} strokeWidth={2}/></span>
            <span>خروج از حساب</span>
          </button>
        </div>
      </aside>

      <div className="min-h-screen lg:mr-[272px]">
        <header className="sticky top-0 z-30 grid h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center border-b border-[#1A3537]/10 bg-white/95 px-3 backdrop-blur-md sm:px-6">
          <div className="flex items-center justify-start">
            <button onClick={() => setMobileOpen(true)} aria-label="باز کردن منو" className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#1A3537]/10 bg-white text-[#1A3637] transition hover:bg-[#F4F8F5] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2 lg:hidden"><Menu size={18}/></button>
          </div>
          <div className="min-w-0 px-2 text-center" aria-label="عنوان و بخش جاری سامانه">
            <p className="truncate text-[13px] font-black tracking-tight text-[#1A3637] sm:text-[15px]">سامانه سامان‌دهی و مدیریت جلسات</p>
            <p className="mt-0.5 truncate text-[10px] font-semibold text-[#718078] sm:text-[11px]" aria-live="polite">{currentPageLabel}</p>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/dashboard/chat" className="kara-chat-button inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[10px] font-bold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2 sm:gap-2 sm:px-3 sm:text-xs">
              <span className="relative inline-flex h-4 w-4 items-center justify-center">
                <MessageCircle size={15}/>
                {unreadMessages > 0 && <UnreadPulse ringClass="ring-[#EEEFE3]"/>}
              </span>
              گفت‌وگوها
            </Link>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "فعال‌کردن حالت روز" : "فعال‌کردن حالت شب"}
              aria-pressed={theme === "dark"}
              title={theme === "dark" ? "حالت روز" : "حالت شب"}
              className="kara-theme-toggle inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2"
            >
              {theme === "dark" ? <Sun size={18} strokeWidth={1.9} aria-hidden="true" /> : <Moon size={18} strokeWidth={1.9} aria-hidden="true" />}
            </button>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1500px] p-4 sm:p-6 lg:p-7">{children}</main>
      </div>
    </div>
  );
}
