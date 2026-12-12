"use client";

import { useAlertMessages } from "@/components/system-alerts";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DotsBackground } from "@/components/backgrounds/dots";

type AuthPayload = { error?: string; request_id?: string; session?: { access_token: string; refresh_token: string }; registration_status?: "active" | "pending"; role?: string | null };

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState("");
  const [busy, setBusy] = useState(false);
  const { setError, setMessage } = useAlertMessages();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setBusy(true);
    try {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
      if (!url || !key) throw new Error("تنظیمات اتصال سامانه کامل نیست.");
      const response = await fetch(`${url}/functions/v1/username-auth`, {
        method: "POST",
        headers: { "Content-Type": "application/json", apikey: key },
        body: JSON.stringify({ action: mode, username, password, ...(mode === "signup" ? { full_name: fullName } : {}) }),
      });
      const result = await response.json() as AuthPayload;
      if (!response.ok || !result.session) {
        const reference = result.request_id ? ` (شناسه پیگیری: ${result.request_id})` : "";
        throw new Error((result.error || "درخواست انجام نشد.") + reference);
      }
      const { error: sessionError } = await createClient().auth.setSession(result.session);
      if (sessionError) throw sessionError;
      setMessage(mode === "signup" ? (result.registration_status === "active" ? "ثبت‌نام با موفقیت انجام شد." : "درخواست ثبت‌نام با موفقیت ارسال شد و برای بررسی به مدیرکل ارجاع شد.") : "ورود با موفقیت انجام شد.");
      router.replace(mode === "signup" && result.registration_status !== "active" ? "/pending" : "/dashboard");
      router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "خطای پیش‌بینی‌نشده رخ داد."); }
    finally { setBusy(false); }
  }

  return <main className="relative isolate flex min-h-screen items-center justify-center bg-white px-5 py-12">
    <DotsBackground />
    <section className="relative z-10 w-full max-w-md rounded-3xl border border-[#1A3537]/10 bg-white p-8 shadow-xl shadow-[#1A3537]/5 sm:p-10">
      <Link href="/" className="text-sm font-bold text-[#17794F]">← بازگشت به صفحه اصلی</Link>
      <div className="mt-8"><p className="text-sm font-bold text-[#17794F]">حساب کاربری</p><h1 className="mt-2 text-2xl font-black">{mode === "signin" ? "ورود به سامانه" : "درخواست ثبت‌نام"}</h1><p className="mt-3 text-sm leading-7 text-[#6B7280]">ورود با نام کاربری و گذرواژه شش‌رقمی انجام می‌شود.</p></div>
      <div className="mt-7 grid grid-cols-2 rounded-xl bg-[#EEEFE3] p-1 text-sm font-bold">
        <button type="button" onClick={() => {setMode("signin");setError("");}} className={`rounded-lg px-3 py-3 ${mode==="signin"?"bg-white text-[#1A3537] shadow-sm":"text-[#818169]"}`}>ورود</button>
        <button type="button" onClick={() => {setMode("signup");setError("");}} className={`rounded-lg px-3 py-3 ${mode==="signup"?"bg-white text-[#1A3537] shadow-sm":"text-[#818169]"}`}>ثبت‌نام</button>
      </div>
      <form onSubmit={submit} className="mt-6 space-y-5">
        {mode==="signup" && <label className="block text-sm font-bold">نام و نام خانوادگی<input required minLength={3} maxLength={120} value={fullName} onChange={e=>setFullName(e.target.value)} className="mt-2 w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 font-normal outline-none focus:border-[#17794F]" /></label>}
        <label htmlFor="login-username" className="block text-sm font-bold">نام کاربری<input id="login-username" name="username" type="text" required minLength={3} maxLength={40} autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={e=>setUsername(e.target.value.toLowerCase())} dir="ltr" className="mt-2 w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 text-left font-normal outline-none focus:border-[#17794F]" placeholder="username" /></label>
        <div><label htmlFor="login-password" className="block text-sm font-bold">گذرواژه شش‌رقمی</label><div className="relative mt-2"><input id="login-password" name="password" type={mode==="signup" || showPassword ? "text" : "password"} required inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} autoComplete={mode==="signin"?"current-password":"new-password"} value={password} onChange={e=>setPassword(e.target.value.replace(/[^0-9]/g,"").slice(0,6))} dir="ltr" className="w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 pr-20 text-left tracking-[0.4em] font-normal outline-none focus:border-[#17794F]" placeholder="••••••" />{mode==="signin" && <button type="button" onClick={()=>setShowPassword(v=>!v)} aria-label={showPassword?"پنهان کردن رمز عبور":"نمایش رمز عبور"} className="absolute inset-y-0 right-3 my-auto h-9 rounded-lg px-2 text-xs font-bold text-[#17794F]">{showPassword ? <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5"><path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 002.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0112 5c6.4 0 10 7 10 7a16 16 0 01-4 4.8"/><path d="M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10.5 10.5 0 004.1-.8"/></svg> : <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>}</button>}</div></div>
        
        <button disabled={busy} className="w-full rounded-xl bg-[#17794F] px-5 py-4 text-sm font-bold text-white transition hover:bg-[#125f3e] disabled:opacity-60">{busy?"در حال بررسی…":mode==="signin"?"ورود به سامانه":"ثبت درخواست"}</button>
      </form>
      <div className="mt-6 space-y-3 text-center"><Link href="/forgot-password" className="block text-xs font-bold text-[#17794F]">فراموشی رمز عبور؟ بازیابی از طریق ربات بله</Link><p className="text-xs leading-6 text-[#818169]">ثبت‌نام پس از بررسی و تأیید مدیرکل فعال می‌شود.</p></div>
    </section>
  </main>;
}
