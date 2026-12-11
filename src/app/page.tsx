import PublicInfo from "./public-info";
import PublicMeetingOverview from "@/components/public-meeting-overview";
import Link from "next/link";
import { DotsBackground } from "@/components/backgrounds/dots";

const features = [
  { number: "۰۱", title: "ثبت و برنامه‌ریزی جلسات", description: "ثبت درخواست جلسه، مدیریت مهمانان و تنظیم زمان برگزاری در یک مسیر روشن." },
  { number: "۰۲", title: "پیگیری مصوبات و اقدامات", description: "تخصیص مسئول، تعیین مهلت و ثبت گزارش پیشرفت تا حصول نتیجه." },
  { number: "۰۳", title: "نظارت و پاسخ‌گویی", description: "گردش‌کار مشخص، ثبت سوابق تغییرات و دسترسی متناسب با نقش سازمانی." },
];

export default function HomePage() {
  return (
    <main className="relative isolate min-h-screen overflow-hidden bg-white">
      <DotsBackground />
      <div className="relative z-10">
      <header className="mx-auto flex max-w-7xl items-center justify-between px-6 py-5 lg:px-10">
        <Link href="/" className="flex items-center gap-3" aria-label="صفحه اصلی">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#1A3537] text-lg font-bold text-white">ج</span>
          <span className="text-sm font-bold sm:text-base">سامانه سامان‌دهی و مدیریت جلسات</span>
        </Link>
        <Link href="/login" className="rounded-xl bg-[#17794F] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#125f3e]">ورود به سامانه</Link>
      </header>

      <PublicInfo section="calendar" />

      <section id="features" className="scroll-mt-6 bg-[#EEEFE3] px-6 py-16 lg:px-10">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-2xl">
            <p className="text-sm font-bold text-[#17794F]">امکانات سامانه</p>
            <h2 className="mt-3 text-3xl font-black leading-relaxed">یک مسیر منسجم برای مدیریت مسئولیت‌ها</h2>
            <p className="mt-3 leading-8 text-[#6B7280]">فرایندها به‌گونه‌ای طراحی شده‌اند که تصمیم‌ها قابل پیگیری و سوابق اقدامات قابل ارزیابی باشند.</p>
          </div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {features.map((feature) => <article key={feature.number} className="rounded-2xl border border-[#1A3537]/10 bg-white p-7"><span className="text-sm font-black text-[#F36241]">{feature.number}</span><h3 className="mt-5 text-lg font-black">{feature.title}</h3><p className="mt-3 text-sm leading-8 text-[#6B7280]">{feature.description}</p></article>)}
          </div>
        </div>
      </section>

      <PublicMeetingOverview />
      <PublicInfo section="contacts" />

      <footer className="mx-auto flex max-w-7xl flex-col gap-3 px-6 py-8 text-xs text-[#818169] sm:flex-row sm:items-center sm:justify-between lg:px-10">
        <span>سامانه سامان‌دهی و مدیریت جلسات</span>
        <span>طراحی‌شده برای نظم‌بخشی به فرایندهای سازمانی</span>
      </footer>
      </div>
    </main>
  );
}
