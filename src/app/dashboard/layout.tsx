"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";

type Role = "director_general" | "responsible_expert" | "followup_expert";
type NavItem = { href: string; label: string; icon: string; roles?: Role[] };

const roleLabels: Record<Role, string> = {
  director_general: "مدیرکل",
  responsible_expert: "کارشناس مسئول",
  followup_expert: "کارشناس پیگیری",
};

const navItems: NavItem[] = [
  { href: "/dashboard", label: "نمای کلی", icon: "⌂" },
  { href: "/dashboard/meetings/list", label: "فهرست جلسات", icon: "▦" },
  { href: "/dashboard/meetings", label: "ثبت درخواست جلسه", icon: "＋" },
  { href: "/dashboard/my-actions", label: "اقدامات ارجاع‌شده", icon: "✓" },
  { href: "/dashboard/notifications", label: "اعلان‌ها", icon: "◉" },
  { href: "/dashboard/chat", label: "گفت‌وگوها", icon: "◌" },
  { href: "/dashboard/profile", label: "پروفایل من", icon: "◍" },
  { href: "/dashboard/reviews", label: "بررسی درخواست جلسات", icon: "⌕", roles: ["director_general", "responsible_expert"] },
  { href: "/dashboard/action-management", label: "مدیریت اقدامات", icon: "▤", roles: ["director_general", "responsible_expert"] },
  { href: "/dashboard/action-reviews", label: "بررسی گزارش اقدامات", icon: "☑", roles: ["director_general", "responsible_expert"] },
  { href: "/dashboard/director", label: "مدیریت کاربران", icon: "♙", roles: ["director_general"] },
  { href: "/dashboard/public-info", label: "اطلاعات عمومی", icon: "▧", roles: ["director_general"] },
  { href: "/dashboard/audit", label: "سوابق نظارتی", icon: "≋", roles: ["director_general"] },
  { href: "/dashboard/exports", label: "گزارش‌گیری و خروجی", icon: "⇩", roles: ["director_general"] },
];

export default function DashboardLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [userName, setUserName] = useState("کاربر سامانه");
  const [role, setRole] = useState<Role | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [ready, setReady] = useState(false);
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
      if (!roles?.[0]?.role) {
        setReady(true);
        return;
      }
      setUserName(profile?.full_name || "کاربر سامانه");
      setRole(roles[0].role as Role);
      setReady(true);
    })();
    return () => { alive = false; };
  }, [router, supabase]);

  async function logout() {
    await supabase.auth.signOut();
    router.replace("/login");
    router.refresh();
  }

  const visibleItems = navItems.filter((item) => role && (!item.roles || item.roles.includes(role)));
  const activeRole = role ? roleLabels[role] : "در حال بررسی";

  if (!ready) return <div className="flex min-h-screen items-center justify-center bg-[#FFFAF0] text-sm text-[#818169]">در حال آماده‌سازی فضای کاربری…</div>;
  if (!role) return <div className="flex min-h-screen items-center justify-center bg-[#FFFAF0] p-5"><div className="w-full max-w-md rounded-3xl bg-white p-8 text-center shadow-lg"><h1 className="text-xl font-black text-[#1A3537]">درخواست عضویت در انتظار تأیید است</h1><p className="mt-3 text-sm leading-7 text-[#818169]">پس از بررسی درخواست و تعیین نقش توسط مدیرکل، دسترسی به بخش‌های سامانه فعال خواهد شد.</p><button onClick={logout} className="mt-6 rounded-xl bg-[#17794F] px-5 py-3 text-sm font-bold text-white">خروج از حساب</button></div></div>;

  return (
    <div className="min-h-screen bg-[#FFFAF0] text-[#1A3537]" dir="rtl">
      {mobileOpen && <button aria-label="بستن منو" className="fixed inset-0 z-40 bg-black/40 lg:hidden" onClick={() => setMobileOpen(false)} />}
      <aside className={`fixed inset-y-0 right-0 z-50 flex w-[282px] flex-col bg-[#1A3537] text-[#FFFAF0] shadow-2xl transition-transform duration-300 lg:translate-x-0 ${mobileOpen ? "translate-x-0" : "translate-x-full"}`}>
        <div className="border-b border-white/10 px-6 pb-6 pt-7">
          <Link href="/dashboard" onClick={() => setMobileOpen(false)} className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#17794F] text-2xl font-black">ج</span>
            <span><strong className="block text-base font-black">سامانه مدیریت جلسات</strong><small className="mt-1 block text-[11px] text-white/55">فضای یکپارچه همکاری و پیگیری</small></span>
          </Link>
        </div>
        <div className="mx-4 mt-5 rounded-2xl bg-white/[0.07] p-4">
          <p className="truncate text-sm font-bold">{userName}</p>
          <p className="mt-1 text-xs text-[#C8D6C9]">{activeRole}</p>
        </div>
        <nav aria-label="منوی اصلی" className="mt-5 flex-1 space-y-1 overflow-y-auto px-3 pb-5">
          <p className="px-3 pb-2 pt-1 text-[10px] font-bold tracking-wider text-white/40">منوی اصلی</p>
          {visibleItems.map((item) => {
            const active = item.href === "/dashboard" ? pathname === item.href : pathname === item.href || pathname.startsWith(item.href + "/");
            return <Link key={item.href} href={item.href} onClick={() => setMobileOpen(false)} className={`flex items-center gap-3 rounded-xl px-3 py-3 text-[13px] font-semibold transition ${active ? "bg-[#17794F] text-white shadow-lg shadow-black/10" : "text-white/75 hover:bg-white/10 hover:text-white"}`}>
              <span className="flex h-6 w-6 items-center justify-center rounded-lg bg-white/10 text-base">{item.icon}</span>
              <span>{item.label}</span>
              {item.href === "/dashboard/chat" && <span className="mr-auto rounded-full bg-[#F36241] px-2 py-0.5 text-[9px] text-white">جدید</span>}
            </Link>;
          })}
        </nav>
        <div className="border-t border-white/10 p-4">
          <button onClick={logout} className="flex w-full items-center gap-3 rounded-xl px-3 py-3 text-sm font-bold text-white/75 transition hover:bg-[#F36241]/15 hover:text-white">
            <span className="flex h-6 w-6 items-center justify-center">↪</span> خروج از حساب
          </button>
          <p className="mt-3 text-center text-[10px] text-white/30">نسخه سازمانی · مدیریت جلسات</p>
        </div>
      </aside>

      <div className="min-h-screen lg:mr-[282px]">
        <header className="sticky top-0 z-30 flex h-[72px] items-center justify-between border-b border-[#1A3537]/10 bg-[#FFFAF0]/95 px-4 backdrop-blur-md sm:px-7">
          <div className="flex items-center gap-3">
            <button onClick={() => setMobileOpen(true)} aria-label="باز کردن منو" className="flex h-10 w-10 items-center justify-center rounded-xl border border-[#1A3537]/10 bg-white text-xl lg:hidden">☰</button>
            <div><p className="text-sm font-black">پنل مدیریت و پیگیری</p><p className="mt-0.5 text-[11px] text-[#818169]">سامانه سامان‌دهی و مدیریت جلسات</p></div>
          </div>
          <Link href="/dashboard/chat" className="rounded-xl bg-[#EEEFE3] px-3 py-2 text-xs font-bold text-[#17794F] transition hover:bg-[#17794F] hover:text-white">گفت‌وگوها</Link>
        </header>
        <main className="mx-auto w-full max-w-[1500px] p-4 sm:p-7 lg:p-8">{children}</main>
      </div>
    </div>
  );
}
