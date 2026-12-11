"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Profile = { full_name: string; username: string };
const shortcuts = [
  { title: "جلسات", description: "مشاهده برنامه جلسات و پیگیری وضعیت درخواست‌ها", href: "/dashboard/meetings/list", icon: "▦" },
  { title: "اقدامات و مصوبات", description: "پیگیری مسئولیت‌ها، مهلت‌ها و گزارش پیشرفت", href: "/dashboard/my-actions", icon: "✓" },
  { title: "گفت‌وگوهای سازمانی", description: "ارتباط خصوصی با همکاران و گفت‌وگوی عمومی کارکنان", href: "/dashboard/chat", icon: "◌" },
];
export default function DashboardPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  useEffect(() => {
    const supabase = createClient();
    let alive = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data } = await supabase.from("profiles").select("full_name,username").eq("id", user.id).maybeSingle();
      if (alive && data) setProfile(data);
    })();
    return () => { alive = false; };
  }, []);
  return <div className="space-y-8">
    <section className="relative overflow-hidden rounded-[28px] bg-[#1A3537] px-6 py-9 text-[#FFFAF0] shadow-xl shadow-[#1A3537]/10 sm:px-10 sm:py-12">
      <div className="relative z-10 max-w-2xl">
        <p className="text-xs font-bold text-[#B9D2C1]">میز کار شما</p>
        <h1 className="mt-3 text-2xl font-black sm:text-3xl">خوش آمدید، {profile?.full_name || "کاربر گرامی"}</h1>
        <p className="mt-4 text-sm leading-8 text-white/70">از این بخش می‌توانید جلسات، اقدامات محول‌شده، اعلان‌ها و ارتباطات کاری خود را در یک محیط یکپارچه مدیریت کنید.</p>
        {profile?.username && <p className="mt-4 text-xs text-white/50">شناسه کاربری: <b dir="ltr">{profile.username}</b></p>}
      </div>
      <div aria-hidden="true" className="absolute -left-12 -top-20 h-64 w-64 rounded-full border-[34px] border-white/[0.04]" />
      <div aria-hidden="true" className="absolute -bottom-28 left-36 h-64 w-64 rounded-full bg-[#17794F]/30 blur-2xl" />
    </section>
    <section>
      <div className="mb-4"><h2 className="text-lg font-black">دسترسی سریع</h2><p className="mt-1 text-xs text-[#818169]">بخش‌های پرکاربرد سامانه</p></div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {shortcuts.map((item) => <Link key={item.href} href={item.href} className="group rounded-2xl border border-[#1A3537]/10 bg-white p-5 transition hover:-translate-y-0.5 hover:border-[#17794F]/40 hover:shadow-lg hover:shadow-[#1A3537]/5">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#EEEFE3] text-xl font-black text-[#17794F] transition group-hover:bg-[#17794F] group-hover:text-white">{item.icon}</div>
          <h3 className="mt-4 font-black">{item.title}</h3><p className="mt-2 text-xs leading-7 text-[#818169]">{item.description}</p>
          <span className="mt-4 inline-block text-xs font-bold text-[#17794F]">ورود به بخش ←</span>
        </Link>)}
      </div>
    </section>
  </div>;
}
