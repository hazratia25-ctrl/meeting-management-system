"use client";

import PublicInfo from "./public-info";
import BlurText from "@/components/BlurText";
import { DotsBackground } from "@/components/backgrounds/dots";
import PublicHeroDashboard from "@/components/public-hero-dashboard";
import Link from "next/link";
import { ArrowLeft, LogIn, Sparkles, CalendarDays, ListChecks, ShieldCheck } from "lucide-react";
const features = [
  {
    number: "۰۱",
    title: "ثبت و برنامه‌ریزی جلسات",
    description: "ثبت درخواست جلسه، مدیریت مهمانان و تنظیم زمان برگزاری در یک مسیر روشن.",
    surface: "bg-[#F2F7F3]",
    border: "border-[#D8E6DC]",
    numberTone: "bg-[#E4F0E7] text-[#17794F]",
  },
  {
    number: "۰۲",
    title: "پیگیری مصوبات و اقدامات",
    description: "تخصیص مسئول، تعیین مهلت و ثبت گزارش پیشرفت تا حصول نتیجه.",
    surface: "bg-[#FFF4EF]",
    border: "border-[#F0DDD5]",
    numberTone: "bg-[#FCE5DC] text-[#D85C3D]",
  },
  {
    number: "۰۳",
    title: "نظارت و پاسخ‌گویی",
    description: "گردش‌کار مشخص، ثبت سوابق تغییرات و دسترسی متناسب با نقش سازمانی.",
    surface: "bg-[#F6F7F1]",
    border: "border-[#E4E5D8]",
    numberTone: "bg-[#EAEBDD] text-[#6D755B]",
  },
];

export default function HomePage() {
  return (
    <main className="relative isolate min-h-screen overflow-hidden bg-white">
      <DotsBackground />
      <div className="relative z-10">
        <header className="mx-auto flex w-full min-w-0 max-w-7xl items-center justify-between gap-2 px-3 py-4 sm:px-6 sm:py-6 lg:px-10">
          <Link href="/" className="flex min-w-0 items-center gap-2 sm:gap-3" aria-label="صفحه اصلی">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl sm:h-11 sm:w-11 bg-[#1A3537] text-lg font-bold text-[#FFFAF0]">ج</span>
            <span className="min-w-0 text-[11px] font-bold leading-5 sm:text-base">سامانه سامان‌دهی و مدیریت جلسات</span>
          </Link>
          <Link href="/login" className="group inline-flex min-h-11 shrink-0 items-center justify-center gap-1.5 rounded-xl border border-[#187A4F]/15 bg-[#187A4F] px-3 py-2.5 text-xs font-bold sm:gap-2 sm:px-5 sm:py-3 sm:text-sm text-white shadow-[0_8px_20px_rgba(24,122,79,0.16)] transition duration-200 hover:-translate-y-0.5 hover:bg-[#146641] hover:shadow-[0_12px_24px_rgba(24,122,79,0.22)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#187A4F]/20 motion-reduce:transform-none"><span>ورود به سامانه</span><span aria-hidden="true" className="transition-transform group-hover:-translate-x-0.5"><ArrowLeft size={17} aria-hidden="true" /></span></Link>
        </header>

        <section className="mx-auto grid w-full min-w-0 max-w-7xl items-center gap-10 px-4 pb-14 pt-8 sm:gap-14 sm:px-6 sm:pb-20 sm:pt-10 lg:grid-cols-2 lg:gap-16 lg:px-10 lg:pt-14">
          <div className="order-2 text-center lg:order-1 lg:text-start">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#DCE8DF] bg-[#F2F7F3] px-4 py-2 text-xs font-bold text-[#17794F]">
              <span className="h-2 w-2 rounded-full bg-[#17794F]" />
              مدیریت یکپارچه جلسات و مصوبات
            </span>
            <h1 className="mt-7 text-3xl leading-[1.5] font-black tracking-tight sm:text-5xl lg:text-[3.35rem]">
              <BlurText text="از تصمیم‌گیری تا اجرا؛" className="inline-block" effect="blur" animateBy="words" direction="top" staggerFrom="start" trigger="view" delay={110} stepDuration={0.7} blur={10} distance={28} />{" "}<span className="text-[#17794F]"><BlurText text="شفاف، منظم و پیوسته" className="inline-block" effect="blur" animateBy="words" direction="top" staggerFrom="start" trigger="view" delay={130} startDelay={1360} stepDuration={0.7} blur={10} distance={28} /></span>
            </h1>
            <p className="mt-6 text-base leading-9 text-[#6B7280] sm:text-lg">
              فضایی یکپارچه برای ثبت و برنامه‌ریزی جلسات، مدیریت مصوبات و پیگیری مسئولیت‌ها؛ با گردش‌کار روشن و دسترسی متناسب با نقش هر کاربر.
            </p>
            <div className="mt-9 flex flex-col items-stretch justify-center gap-3 sm:flex-row sm:flex-wrap lg:justify-start">
              <Link href="/login" className="group inline-flex min-h-12 items-center justify-center gap-3 rounded-2xl bg-[#187A4F] px-7 py-4 text-sm font-black text-white shadow-[0_12px_26px_rgba(24,122,79,0.19)] transition duration-200 hover:-translate-y-0.5 hover:bg-[#146641] hover:shadow-[0_16px_30px_rgba(24,122,79,0.24)] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#187A4F]/20 motion-reduce:transform-none"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-white/15" aria-hidden="true"><LogIn size={17} strokeWidth={2} /></span><span>ورود به پنل کاربری</span></Link>
              <a href="#features" className="group inline-flex min-h-12 items-center justify-center gap-3 rounded-2xl border border-[#D8E6DC] bg-white px-7 py-4 text-sm font-bold text-[#1A3537] shadow-[0_6px_18px_rgba(26,53,55,0.045)] transition duration-200 hover:-translate-y-0.5 hover:border-[#187A4F]/40 hover:bg-[#F5F9F6] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#187A4F]/15 motion-reduce:transform-none"><span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#EAF3ED] text-[#187A4F]" aria-hidden="true"><Sparkles size={17} strokeWidth={1.9} /></span><span>آشنایی با امکانات</span><ArrowLeft size={16} aria-hidden="true" className="text-[#187A4F] transition-transform group-hover:-translate-x-0.5" /></a>
            </div>
          </div>
          <div className="order-1 w-full min-w-0 lg:order-2">
            <PublicHeroDashboard />
          </div>
        </section>

        <PublicInfo section="calendar" />

        <section id="features" className="bg-white px-6 py-16 lg:px-10">
          <div className="mx-auto max-w-7xl">
            <div className="mx-auto max-w-2xl text-center">
              <p className="text-sm font-bold text-[#17794F]">امکانات سامانه</p>
              <h2 className="mt-3 text-3xl font-black leading-relaxed text-[#1A3537]">یک مسیر منسجم برای مدیریت مسئولیت‌ها</h2>
              <p className="mt-3 leading-8 text-[#6B7280]">فرایندها به‌گونه‌ای طراحی می‌شوند که تصمیم‌ها قابل پیگیری و سوابق اقدامات قابل ارزیابی باشند.</p>
            </div>
            <div className="mt-11 grid gap-5 md:grid-cols-3">
              {features.map((feature, index) => {
                const FeatureIcon = [CalendarDays, ListChecks, ShieldCheck][index];
                return (
                  <article key={feature.number} className={`group relative isolate overflow-hidden rounded-[1.65rem] border ${feature.border} ${feature.surface} p-6 shadow-[0_8px_28px_rgba(26,53,55,0.045)] transition-all duration-300 hover:-translate-y-1.5 hover:shadow-[0_18px_42px_rgba(26,53,55,0.10)] motion-reduce:transform-none motion-reduce:transition-none sm:p-7`}>
                    <span aria-hidden="true" className="pointer-events-none absolute -left-8 -top-10 -z-10 h-36 w-36 rounded-full bg-white/55 blur-2xl transition-transform duration-500 group-hover:scale-125 motion-reduce:transition-none" />
                    <span aria-hidden="true" className="pointer-events-none absolute -left-1 top-1 z-0 select-none text-[7rem] font-black leading-none tracking-tighter text-[#1A3537]/[0.055] sm:text-[7.5rem]">
                      {feature.number}
                    </span>
                    <div className="relative z-10 flex items-start">
                      <span className={`inline-flex h-14 w-14 items-center justify-center rounded-2xl ${feature.numberTone} shadow-sm ring-1 ring-black/[0.03]`}>
                        <FeatureIcon size={25} strokeWidth={1.8} aria-hidden="true" />
                      </span>
                    </div>
                    <h3 className="mt-6 text-lg font-black leading-8 text-[#1A3537]">{feature.title}</h3>
                    <p className="mt-3 text-sm leading-8 text-[#68756D]">{feature.description}</p>
                    <div className="mt-6 flex items-center gap-2 text-xs font-bold text-[#17794F]">
                      <span className="h-px w-7 rounded-full bg-current transition-all duration-300 group-hover:w-12 motion-reduce:transition-none" />
                      <span>مدیریت یکپارچه و قابل پیگیری</span>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        <PublicInfo section="contacts" />

        <footer className="mx-auto flex max-w-7xl flex-col gap-3 border-t border-[#E5ECE6] px-6 py-8 text-xs text-[#818169] sm:flex-row sm:items-center sm:justify-between lg:px-10">
          <span>سامانه سامان‌دهی و مدیریت جلسات</span>
          <span>طراحی‌شده برای نظم‌بخشی به فرایندهای سازمانی</span>
        </footer>
      </div>
    </main>
  );
}
