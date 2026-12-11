import Link from "next/link";

export default function LoginPage() {
  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-12">
      <section className="w-full max-w-md rounded-3xl border border-[#1A3537]/10 bg-white p-8 shadow-xl shadow-[#1A3537]/5 sm:p-10">
        <Link href="/" className="text-sm font-bold text-[#17794F]">← بازگشت به صفحه اصلی</Link>
        <div className="mt-8"><p className="text-sm font-bold text-[#17794F]">ورود کاربران</p><h1 className="mt-2 text-2xl font-black">ورود به سامانه</h1><p className="mt-3 text-sm leading-7 text-[#6B7280]">ورود با نام کاربری و گذرواژه شش‌رقمی انجام می‌شود.</p></div>
        <div className="mt-8 rounded-2xl bg-[#FFFAF0] p-5 text-sm leading-8 text-[#818169]">فرم ورود در مرحله بعد به تابع امن <code dir="ltr">username-auth</code> متصل خواهد شد. در این نسخه هنوز ورود واقعی فعال نیست.</div>
        <p className="mt-6 text-center text-xs text-[#818169]">برای دریافت دسترسی، درخواست ثبت‌نام باید توسط مدیرکل بررسی شود.</p>
      </section>
    </main>
  );
}
