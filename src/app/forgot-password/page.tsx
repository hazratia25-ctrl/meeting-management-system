"use client";

import { useAlertMessages } from "@/components/system-alerts";

import Link from "next/link";
import CodeSlots from "@/components/CodeSlots";
import PasswordStrengthMeter from "@/components/PasswordStrengthMeter";
import { FormEvent, useState } from "react";

type ApiResult = { ok?: boolean; error?: string; message?: string };

async function callRecovery(payload: Record<string, string>): Promise<ApiResult> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("تنظیمات اتصال سامانه کامل نیست.");
  const response = await fetch(`${url}/functions/v1/bale-account`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: key },
    body: JSON.stringify(payload),
  });
  const result = await response.json() as ApiResult;
  if (!response.ok) throw new Error(result.error || "درخواست انجام نشد.");
  return result;
}

export default function ForgotPasswordPage() {
  const [username, setUsername] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const { setError, setMessage } = useAlertMessages();

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await callRecovery({ action: "request_recovery", username: username.trim().toLowerCase() });
      setSent(true);
      setMessage(result.message || "اگر حساب واجد شرایط باشد، کد بازیابی به بله ارسال می‌شود. پوشه پیام‌های ربات را بررسی کنید.");
    } catch (e) { setError(e instanceof Error ? e.message : "خطای پیش‌بینی‌نشده رخ داد."); }
    finally { setBusy(false); }
  }

  async function complete(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (password !== confirm) { setError("تکرار رمز عبور با رمز جدید یکسان نیست."); return; }
    setBusy(true); setError(""); setMessage("");
    try {
      const result = await callRecovery({ action: "complete_recovery", username: username.trim().toLowerCase(), code, new_password: password });
      setMessage(result.message || "رمز عبور تغییر کرد. اکنون می‌توانید وارد شوید.");
      setSent(false); setCode(""); setPassword(""); setConfirm("");
    } catch (e) { setError(e instanceof Error ? e.message : "خطای پیش‌بینی‌نشده رخ داد."); }
    finally { setBusy(false); }
  }

  return <main className="flex min-h-screen items-center justify-center px-5 py-12">
    <section className="w-full max-w-md rounded-3xl border border-[#1A3537]/10 bg-white p-8 shadow-xl shadow-[#1A3537]/5 sm:p-10">
      <Link href="/login" className="text-sm font-bold text-[#17794F]">← بازگشت به ورود</Link>
      <p className="mt-8 text-sm font-bold text-[#17794F]">بازیابی حساب</p>
      <h1 className="mt-2 text-2xl font-black text-[#1A3537]">بازیابی رمز عبور</h1>
      <p className="mt-3 text-sm leading-7 text-[#6B7280]">کد یک‌بارمصرف به گفت‌وگوی تأییدشده شما در ربات بله ارسال می‌شود. کد ده دقیقه اعتبار دارد.</p>
      
      
      {!sent ? <form onSubmit={requestCode} className="mt-6 space-y-5">
        <label className="block text-sm font-bold">نام کاربری
          <input required minLength={3} maxLength={40} autoComplete="username" value={username} onChange={e=>setUsername(e.target.value.toLowerCase())} dir="ltr" className="mt-2 w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 text-left font-normal"/>
        </label>
        <button disabled={busy} className="w-full rounded-xl bg-[#17794F] px-5 py-4 text-sm font-bold text-white disabled:opacity-50">{busy?"در حال ارسال درخواست…":"ارسال کد به ربات بله"}</button>
      </form> : <form onSubmit={complete} className="mt-6 space-y-5">
        <label className="block text-sm font-bold">کد شش‌رقمی دریافت‌شده
          <div className="mt-2" dir="ltr"><CodeSlots value={code} onChange={setCode} length={6} mask={false} name="recovery-code" autoComplete="one-time-code" ariaLabel="کد یک‌بارمصرف شش‌رقمی بله" slotSize={42} gap={5} /></div>
        </label>
        <div><label className="block text-sm font-bold" htmlFor="recovery-new-password">رمز جدید شش‌رقمی</label><div className="relative mt-2"><input id="recovery-new-password" required type={showNewPassword?"text":"password"} autoComplete="new-password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={password} onChange={e=>setPassword(e.target.value.replace(/\D/g,"").slice(0,6))} dir="ltr" className="w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 pr-20 text-center tracking-[0.5em] font-normal"/><button type="button" onClick={()=>setShowNewPassword(v=>!v)} aria-label={showNewPassword?"پنهان کردن رمز جدید":"نمایش رمز جدید"} className="absolute inset-y-0 right-3 my-auto h-9 rounded-lg px-2 text-xs font-bold text-[#17794F]">{showNewPassword ? <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5"><path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 002.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0112 5c6.4 0 10 7 10 7a16 16 0 01-4 4.8"/><path d="M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10.5 10.5 0 004.1-.8"/></svg> : <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>}</button></div><PasswordStrengthMeter value={password} /></div>
        <div><label className="block text-sm font-bold" htmlFor="recovery-confirm-password">تکرار رمز جدید</label><div className="relative mt-2"><input id="recovery-confirm-password" required type={showConfirmPassword?"text":"password"} autoComplete="new-password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={confirm} onChange={e=>setConfirm(e.target.value.replace(/\D/g,"").slice(0,6))} dir="ltr" className="w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 pr-20 text-center tracking-[0.5em] font-normal"/><button type="button" onClick={()=>setShowConfirmPassword(v=>!v)} aria-label={showConfirmPassword?"پنهان کردن تکرار رمز":"نمایش تکرار رمز"} className="absolute inset-y-0 right-3 my-auto h-9 rounded-lg px-2 text-xs font-bold text-[#17794F]">{showConfirmPassword ? <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5"><path d="M3 3l18 18"/><path d="M10.6 10.6a2 2 0 002.8 2.8"/><path d="M9.9 5.2A10.8 10.8 0 0112 5c6.4 0 10 7 10 7a16 16 0 01-4 4.8"/><path d="M6.2 6.2C3.5 8 2 12 2 12s3.6 7 10 7a10.5 10.5 0 004.1-.8"/></svg> : <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className="h-5 w-5"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>}</button></div></div>
        <button disabled={busy} className="w-full rounded-xl bg-[#17794F] px-5 py-4 text-sm font-bold text-white disabled:opacity-50">{busy?"در حال تغییر رمز…":"تأیید کد و تغییر رمز"}</button>
        <button type="button" onClick={()=>{setSent(false);setCode("");setError("");setMessage("");}} className="w-full text-xs font-bold text-[#818169]">درخواست کد تازه</button>
      </form>}
      <p className="mt-6 text-xs leading-6 text-[#818169]">برای بازیابی، حساب بله باید پیش‌تر از داخل سامانه به‌صورت تأییدشده متصل شده باشد. پاسخ سامانه وجود یا عدم وجود نام کاربری را افشا نمی‌کند.</p>
    </section>
  </main>;
}
