"use client";

import { useAlertMessages } from "@/components/system-alerts";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  Activity, Bell, CalendarDays, ClipboardCheck, ClipboardList, FileBarChart2,
  History, LayoutDashboard, LogOut, MessageCircle, Settings2, ShieldCheck,
  UserCircle2, Users, Menu,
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
  const { setError, setMessage } = useAlertMessages();
  const supabase = useMemo(() => createClient(), []);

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
  const activeRole = role ? roleLabels[role] : "در حال بررسی";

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
      <aside className={`fixed inset-y-0 right-0 z-50 flex w-[272px] flex-col border-l border-white/10 bg-[#1A3537] text-[#FFFAF0] shadow-2xl transition-transform duration-300 lg:translate-x-0 ${mobileOpen ? "translate-x-0" : "translate-x-full"}`}>
        <div className="border-b border-white/10 bg-gradient-to-l from-[#214746] to-[#1A3537] px-5 pb-5 pt-6">
          <Link href="/dashboard" onClick={() => setMobileOpen(false)} className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl border border-white/15 bg-gradient-to-br from-[#F36241] to-[#D95134] text-xl font-black text-white shadow-lg shadow-black/15">ج</span>
            <span><strong className="block text-sm font-black">سامانه مدیریت جلسات</strong><small className="mt-1 block text-[10px] text-white/55">فضای کار و پیگیری</small></span>
          </Link>
        </div>
        <div className="mx-3 mt-4 flex items-center gap-3 rounded-2xl border border-white/10 bg-gradient-to-l from-white/[0.09] to-white/[0.04] p-3.5 shadow-inner">
          <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-white/10">
            {avatarUrl ? <Image src={avatarUrl} alt={`تصویر پروفایل ${userName}`} fill unoptimized sizes="48px" className="object-cover" /> : <span className="flex h-full w-full items-center justify-center text-lg font-black text-[#FFFAF0]">{userName.slice(0, 1)}</span>}
          </div>
          <div className="min-w-0">
            <p className="truncate text-sm font-bold">{userName}</p>
            <p className="mt-1 text-[11px] text-[#C8D6C9]">{activeRole}</p>
          </div>
        </div>
        <nav aria-label="منوی اصلی" className="hide-scrollbar mt-4 flex-1 space-y-1 overflow-y-auto px-3 pb-4">
          {Array.from(new Set(visibleItems.map((item) => item.section))).map((section) => (
            <section key={section} className="mb-3">
              <p className="px-3 pb-1.5 pt-2 text-[10px] font-bold text-white/40">{section}</p>
              <div className="space-y-1">
                {visibleItems.filter((item) => item.section === section).map((item) => {
                  const active = item.href === "/dashboard" ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
                  const Icon = item.icon;
                  return <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)} aria-current={active ? "page" : undefined} className={`group flex min-h-11 items-center gap-3 rounded-xl border px-3 py-2.5 text-[12px] font-semibold transition-all duration-200 ${active ? "border-[#4D9A78]/30 bg-gradient-to-l from-[#187A4F] to-[#21684D] text-white shadow-md shadow-black/10" : "border-transparent text-white/75 hover:border-white/10 hover:bg-white/[0.07] hover:text-white"}`}>
                    <span className="relative inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center">
                      <Icon size={17} strokeWidth={1.8} className="text-[#F36241]" aria-hidden="true"/>
                    </span>
                    <span className="inline-flex min-w-0 items-center gap-2">
                      {((item.href === "/dashboard/notifications" && unreadNotifications > 0) ||
                        (item.href === "/dashboard/chat" && unreadMessages > 0)) && (
                        <span className="relative inline-flex h-2.5 w-2.5 shrink-0 items-center justify-center" aria-label="مورد خوانده‌نشده" title="مورد خوانده‌نشده">
                          <span className="unread-pulse-ring absolute h-2 w-2 rounded-full bg-[#F36241]" />
                          <span className="relative h-2 w-2 rounded-full bg-[#F36241] ring-2 ring-[#1A3537]" />
                        </span>
                      )}
                      {item.label}
                    </span>
                  </Link>;
                })}
              </div>
            </section>
          ))}
        </nav>
        <div className="border-t border-white/10 p-3">
          <button onClick={() => setLogoutConfirmOpen(true)} className="flex w-full items-center gap-2.5 rounded-xl border border-red-400/25 bg-red-500/10 px-3 py-3 text-xs font-bold text-red-200 transition hover:border-red-400/50 hover:bg-red-600 hover:text-white">
            <LogOut size={17} strokeWidth={2}/>
            خروج از حساب
          </button>
          
        </div>
      </aside>

      <div className="min-h-screen lg:mr-[272px]">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#1A3537]/10 bg-white/95 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileOpen(true)} aria-label="باز کردن منو" className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#1A3537]/10 bg-white text-[#1A3537] lg:hidden"><Menu size={18}/></button>
            <div><p className="text-sm font-black">پنل مدیریت و پیگیری</p><p className="mt-0.5 text-[10px] text-[#818169]">سامانه سامان‌دهی و مدیریت جلسات</p></div>
          </div>
          <Link href="/dashboard/chat" className="inline-flex items-center gap-2 rounded-lg bg-[#EEEFE3] px-3 py-2 text-xs font-bold text-[#17794F] transition hover:bg-[#17794F] hover:text-white">
            <span className="relative inline-flex h-4 w-4 items-center justify-center">
              <MessageCircle size={15}/>
              {unreadMessages > 0 && <UnreadPulse ringClass="ring-[#EEEFE3]"/>}
            </span>
            گفت‌وگوها
          </Link>
        </header>
        <main className="mx-auto w-full max-w-[1500px] p-4 sm:p-6 lg:p-7">{children}</main>
      </div>
    </div>
  );
}
