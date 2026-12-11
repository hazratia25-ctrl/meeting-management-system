import PublicInfo from "./public-info";
import PublicMeetingOverview from "@/components/public-meeting-overview";
import PublicHeroDashboard from "@/components/public-hero-dashboard";
import { DotsBackground } from "@/components/backgrounds/dots";
import Link from "next/link";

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
      <header className="mx-auto flex max-w-7xl items-center justify-between px-6 py-6 lg:px-10">
        <Link href="/" className="flex items-center gap-3" aria-label="صفحه اصلی">
          <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#1A3537] text-lg font-bold text-[#FFFAF0]">ج</span>
          <span className="text-sm font-bold sm:text-base">سامانه سامان‌دهی و مدیریت جلسات</span>
        </Link>
        <Link href="/login" className="rounded-xl bg-[#17794F] px-5 py-3 text-sm font-bold text-white transition hover:bg-[#125f3e]">ورود به سامانه</Link>
      </header>

      <section className="mx-auto grid max-w-7xl items-center gap-12 px-6 pb-20 pt-14 lg:grid-cols-[1.15fr_.85fr] lg:px-10 lg:pb-28 lg:pt-20">
        <div>
          <span className="inline-flex items-center gap-2 rounded-full bg-[#EEEFE3] px-4 py-2 text-xs font-bold text-[#17794F]">
            <span className="h-2 w-2 rounded-full bg-[#17794F]" /> مدیریت یکپارچه جلسات و مصوبات
          </span>
          <h1 className="mt-7 max-w-3xl text-4xl leading-[1.55] font-black tracking-tight sm:text-5xl lg:text-6xl">از تصمیم‌گیری تا اجرا؛ <span className="text-[#17794F]">شفاف، منظم و پیوسته</span></h1>
          <p className="mt-6 max-w-2xl text-base leading-9 text-[#6B7280] sm:text-lg">فضایی یکپارچه برای ثبت و برنامه‌ریزی جلسات، مدیریت مصوبات و پیگیری مسئولیت‌ها؛ با گردش‌کار روشن و دسترسی متناسب با نقش هر کاربر.</p>
          <div className="mt-9 flex flex-wrap gap-3">
            <Link href="/login" className="rounded-xl bg-[#17794F] px-7 py-4 text-sm font-bold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#125f3e]">ورود به پنل کاربری</Link>
            <a href="#features" className="rounded-xl border border-[#1A3537]/15 bg-white/70 px-7 py-4 text-sm font-bold text-[#1A3537] transition hover:bg-white">آشنایی با امکانات</a>
          </div>
        </div>
        <PublicHeroDashboard />
      </section>

      <PublicInfo section="calendar" />

      <section id="features" className="bg-white px-6 py-20 lg:px-10">
        <div className="mx-auto max-w-7xl">
          <div className="max-w-2xl"><p className="text-sm font-bold text-[#17794F]">امکانات سامانه</p><h2 className="mt-3 text-3xl font-black leading-relaxed">یک مسیر منسجم برای مدیریت مسئولیت‌ها</h2><p className="mt-3 leading-8 text-[#6B7280]">فرایندها به‌گونه‌ای طراحی می‌شوند که تصمیم‌ها قابل پیگیری و سوابق اقدامات قابل ارزیابی باشند.</p></div>
          <div className="mt-10 grid gap-5 md:grid-cols-3">
            {features.map((feature) => <article key={feature.number} className="group rounded-2xl border border-[#DCE8DF] bg-white p-7 shadow-sm transition duration-200 hover:-translate-y-1 hover:border-[#17794F]/35 hover:shadow-lg hover:shadow-[#1A3537]/5"><span className="inline-flex h-9 min-w-9 items-center justify-center rounded-xl bg-[#FFF1EC] px-2 text-sm font-black text-[#F36241]">{feature.number}</span><h3 className="mt-5 text-lg font-black text-[#1A3537]">{feature.title}</h3><p className="mt-3 text-sm leading-8 text-[#68756D]">{feature.description}</p><span className="mt-6 block h-1 w-10 rounded-full bg-[#17794F]/75 transition-all group-hover:w-16" /></article>)}
          </div>
        </div>
      </section>
      <PublicMeetingOverview />
      <PublicInfo section="contacts" />
      <footer className="mx-auto flex max-w-7xl flex-col gap-3 px-6 py-8 text-xs text-[#818169] sm:flex-row sm:items-center sm:justify-between lg:px-10"><span>سامانه سامان‌دهی و مدیریت جلسات</span><span>طراحی‌شده برای نظم‌بخشی به فرایندهای سازمانی</span></footer>
      </div>
    </main>
  );
}
