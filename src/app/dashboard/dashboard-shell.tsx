"use client";

import { useAlertMessages } from "@/components/system-alerts";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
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
  { href: "/dashboard/meetings/list", label: "فهرست جلسات", icon: CalendarDays, section: "جلسات" },
  { href: "/dashboard/meetings", label: "ثبت درخواست جلسه", icon: ClipboardList, section: "جلسات" },
  { href: "/dashboard/reviews", label: "بررسی درخواست جلسات", icon: ShieldCheck, section: "جلسات", roles: ["director_general", "responsible_expert"] },
  { href: "/dashboard/my-actions", label: "اقدامات ارجاع‌شده", icon: ClipboardCheck, section: "اقدامات و پیگیری" },
  { href: "/dashboard/action-management", label: "مدیریت اقدامات", icon: Settings2, section: "اقدامات و پیگیری", roles: ["director_general", "responsible_expert"] },
  { href: "/dashboard/action-reviews", label: "بررسی گزارش اقدامات", icon: Activity, section: "اقدامات و پیگیری", roles: ["director_general", "responsible_expert"] },
  { href: "/dashboard/exports", label: "گزارش‌گیری و خروجی", icon: FileBarChart2, section: "اقدامات و پیگیری", roles: ["director_general"] },
  { href: "/dashboard/notifications", label: "اعلان‌ها", icon: Bell, section: "ارتباطات" },
  { href: "/dashboard/chat", label: "گفت‌وگوها", icon: MessageCircle, section: "ارتباطات" },
  { href: "/dashboard/profile", label: "پروفایل من", icon: UserCircle2, section: "حساب کاربری" },
  { href: "/dashboard/director", label: "مدیریت کاربران", icon: Users, section: "مدیریت سامانه", roles: ["director_general"] },
  { href: "/dashboard/public-info", label: "اطلاعات عمومی", icon: CalendarDays, section: "مدیریت سامانه", roles: ["director_general"] },
  { href: "/dashboard/audit", label: "سوابق نظارتی", icon: History, section: "مدیریت سامانه", roles: ["director_general"] },
];

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [userName, setUserName] = useState("کاربر سامانه");
  const [role, setRole] = useState<Role | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [ready, setReady] = useState(false);
  const { setError, setMessage } = useAlertMessages();
  const supabase = useMemo(() => createClient(), []);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.replace("/login"); return; }
      const [{ data: profile }, { data: roles }] = await Promise.all([
        supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", user.id).eq("is_active", true).limit(1),
      ]);
      if (!alive) return;
      if (!roles?.[0]?.role) { setReady(true); return; }
      setUserName(profile?.full_name || "کاربر سامانه");
      setRole(roles[0].role as Role);
      setReady(true);
    })();
    return () => { alive = false; };
  }, [router, supabase]);

  async function logout() {
    const { error } = await supabase.auth.signOut();
    if (error) { setError(error.message || "خروج از حساب انجام نشد."); return; }
    setMessage("با موفقیت از سامانه خارج شدید.");
    router.replace("/login");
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
  if (!role) return <div className="flex min-h-screen items-center justify-center bg-white p-5"><div className="w-full max-w-md rounded-3xl border border-[#1A3537]/10 bg-white p-8 text-center shadow-lg"><h1 className="text-xl font-black text-[#1A3537]">درخواست عضویت در انتظار تأیید است</h1><p className="mt-3 text-sm leading-7 text-[#68756D]">پس از بررسی درخواست و تعیین نقش توسط مدیرکل، دسترسی به بخش‌های سامانه فعال خواهد شد.</p><button onClick={logout} className="mt-6 inline-flex items-center gap-2 rounded-xl bg-red-600 px-5 py-3 text-sm font-bold text-white transition hover:bg-red-700"><LogOut size={17}/> خروج از حساب</button></div></div>;

  return (
    <div className="min-h-screen bg-white text-[#1A3537]" dir="rtl">
      {mobileOpen && <button aria-label="بستن منو" className="fixed inset-0 z-40 bg-[#102526]/45 backdrop-blur-[2px] lg:hidden" onClick={() => setMobileOpen(false)} />}
      <aside className={`fixed inset-y-0 right-0 z-50 flex w-[248px] flex-col border-l border-white/10 bg-[#1A3537] text-[#FFFAF0] shadow-2xl transition-transform duration-300 lg:translate-x-0 ${mobileOpen ? "translate-x-0" : "translate-x-full"}`}>
        <div className="border-b border-white/10 px-5 pb-5 pt-6">
          <Link href="/dashboard" onClick={() => setMobileOpen(false)} className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#17794F] text-xl font-black">ج</span>
            <span><strong className="block text-sm font-black">سامانه مدیریت جلسات</strong><small className="mt-1 block text-[10px] text-white/55">فضای یکپارچه همکاری و پیگیری</small></span>
          </Link>
        </div>
        <div className="mx-3 mt-4 rounded-xl border border-white/10 bg-white/[0.06] p-3">
          <p className="truncate text-sm font-bold">{userName}</p>
          <p className="mt-1 text-[11px] text-[#C8D6C9]">{activeRole}</p>
        </div>
        <nav aria-label="منوی اصلی" className="hide-scrollbar mt-4 flex-1 space-y-1 overflow-y-auto px-2.5 pb-4">
          {Array.from(new Set(visibleItems.map((item) => item.section))).map((section) => (
            <section key={section} className="mb-3">
              <p className="px-3 pb-1.5 pt-2 text-[10px] font-bold text-white/40">{section}</p>
              <div className="space-y-1">
                {visibleItems.filter((item) => item.section === section).map((item) => {
                  const active = item.href === "/dashboard" ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
                  const Icon = item.icon;
                  return <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)} aria-current={active ? "page" : undefined} className={`flex min-h-10 items-center gap-2.5 rounded-lg px-3 py-2.5 text-[12px] font-semibold transition-colors ${active ? "bg-[#17794F] text-white shadow-sm" : "text-white/75 hover:bg-white/10 hover:text-white"}`}>
                    <Icon size={17} strokeWidth={1.8} aria-hidden="true"/>
                    <span>{item.label}</span>
                    {item.href === "/dashboard/chat" && <span className="mr-auto rounded-full bg-[#F36241] px-2 py-0.5 text-[9px] text-white">جدید</span>}
                  </Link>;
                })}
              </div>
            </section>
          ))}
        </nav>
        <div className="border-t border-white/10 p-3">
          <button onClick={logout} className="flex w-full items-center gap-2.5 rounded-xl border border-red-400/25 bg-red-500/10 px-3 py-3 text-xs font-bold text-red-200 transition hover:border-red-400/50 hover:bg-red-600 hover:text-white">
            <LogOut size={17} strokeWidth={2}/>
            خروج از حساب
          </button>
          <p className="mt-3 text-center text-[10px] text-white/30">نسخه سازمانی · مدیریت جلسات</p>
        </div>
      </aside>

      <div className="min-h-screen lg:mr-[248px]">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between border-b border-[#1A3537]/10 bg-white/95 px-4 backdrop-blur-md sm:px-6">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileOpen(true)} aria-label="باز کردن منو" className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#1A3537]/10 bg-white text-[#1A3537] lg:hidden"><Menu size={18}/></button>
            <div><p className="text-sm font-black">پنل مدیریت و پیگیری</p><p className="mt-0.5 text-[10px] text-[#818169]">سامانه سامان‌دهی و مدیریت جلسات</p></div>
          </div>
          <Link href="/dashboard/chat" className="inline-flex items-center gap-2 rounded-lg bg-[#EEEFE3] px-3 py-2 text-xs font-bold text-[#17794F] transition hover:bg-[#17794F] hover:text-white"><MessageCircle size={15}/> گفت‌وگوها</Link>
        </header>
        <main className="mx-auto w-full max-w-[1500px] p-4 sm:p-6 lg:p-7">{children}</main>
      </div>
    </div>
  );
}
