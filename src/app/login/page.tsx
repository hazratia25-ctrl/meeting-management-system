"use client";

import { useAlertMessages } from "@/components/system-alerts";

import Link from "next/link";
import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DotsBackground } from "@/components/backgrounds/dots";
import CodeSlots from "@/components/CodeSlots";
import PasswordStrengthMeter from "@/components/PasswordStrengthMeter";
import { ArrowLeft, Eye, EyeOff } from "lucide-react";

type AuthPayload = { error?: string; request_id?: string; session?: { access_token: string; refresh_token: string }; registration_status?: "active" | "pending"; role?: string | null };

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordStatus, setPasswordStatus] = useState<"idle" | "success" | "error">("idle");
  const [fullName, setFullName] = useState("");
  const [busy, setBusy] = useState(false);
  const { setError, setMessage } = useAlertMessages();

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setError(""); setPasswordStatus("idle"); setBusy(true);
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
      if (mode === "signin") setPasswordStatus("success");
      setMessage(mode === "signup" ? (result.registration_status === "active" ? "ثبت‌نام با موفقیت انجام شد." : "درخواست ثبت‌نام با موفقیت ارسال شد و برای بررسی به مدیرکل ارجاع شد.") : "ورود با موفقیت انجام شد.");
      router.replace(mode === "signup" && result.registration_status !== "active" ? "/pending" : "/dashboard");
      router.refresh();
    } catch (e) { if (mode === "signin") setPasswordStatus("error"); setError(e instanceof Error ? e.message : "خطای پیش‌بینی‌نشده رخ داد."); }
    finally { setBusy(false); }
  }

  return <main className="relative isolate flex min-h-screen items-center justify-center bg-white px-5 py-12">
    <DotsBackground />
    <section className="relative z-10 w-full max-w-md rounded-3xl border border-[#1A3537]/10 bg-white p-8 shadow-xl shadow-[#1A3537]/5 sm:p-10">
      <div className="mt-0 flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-sm font-bold text-[#17794F]">حساب کاربری</p>
          <h1 className="mt-2 text-2xl font-black">{mode === "signin" ? "ورود به سامانه" : "درخواست ثبت‌نام"}</h1>
        </div>
        <span aria-hidden="true" className="-mt-6 flex shrink-0 items-center justify-center">
          {mode === "signin" ? (
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="96"
              height="96"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#ECA092"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 8v-2a2 2 0 0 1 2 -2h7a2 2 0 0 1 2 2v12a2 2 0 0 1 -2 2h-7a2 2 0 0 1 -2 -2v-2" />
              <path d="M3 12h13l-3 -3" />
              <path d="M13 15l3 -3" />
            </svg>
          ) : (
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="96"
              height="96"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#ECA092"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M18.9 7a8 8 0 0 1 1.1 5v1a6 6 0 0 0 .8 3" />
              <path d="M8 11a4 4 0 0 1 8 0v1a10 10 0 0 0 2 6" />
              <path d="M12 11v2a14 14 0 0 0 2.5 8" />
              <path d="M8 15a18 18 0 0 0 1.8 6" />
              <path d="M4.9 19a22 22 0 0 1 -.9 -7v-1a8 8 0 0 1 12 -6.95" />
            </svg>
          )}
        </span>
      </div>
      <div className="mt-7 grid grid-cols-2 rounded-xl bg-[#EEEFE3] p-1 text-sm font-bold">
        <button type="button" onClick={() => {setMode("signin");setError("");setPasswordStatus("idle");}} className={`rounded-lg px-3 py-3 ${mode==="signin"?"bg-white text-[#1A3537] shadow-sm":"text-[#818169]"}`}>ورود</button>
        <button type="button" onClick={() => {setMode("signup");setError("");setPasswordStatus("idle");}} className={`rounded-lg px-3 py-3 ${mode==="signup"?"bg-white text-[#1A3537] shadow-sm":"text-[#818169]"}`}>ثبت‌نام</button>
      </div>
      <form onSubmit={submit} className="mt-6 space-y-5">
        {mode==="signup" && (
          <label className="block text-sm font-bold">
            <span className="mb-2 inline-flex items-center gap-2">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#e8604c"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4" />
                <path d="M13.5 6.5l4 4" />
              </svg>
              <span>نام و نام خانوادگی</span>
            </span>
            <input required minLength={3} maxLength={120} value={fullName} onChange={e=>setFullName(e.target.value)} className="w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 font-normal outline-none focus:border-[#17794F]" />
          </label>
        )}
        <label htmlFor="login-username" className="block text-sm font-bold">
          <span className="mb-2 inline-flex items-center gap-2">
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#e8604c"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M12 17v4" />
              <path d="M10 20l4 -2" />
              <path d="M10 18l4 2" />
              <path d="M5 17v4" />
              <path d="M3 20l4 -2" />
              <path d="M3 18l4 2" />
              <path d="M19 17v4" />
              <path d="M17 20l4 -2" />
              <path d="M17 18l4 2" />
              <path d="M9 6a3 3 0 1 0 6 0a3 3 0 0 0 -6 0" />
              <path d="M7 14a2 2 0 0 1 2 -2h6a2 2 0 0 1 2 2" />
            </svg>
            <span>نام کاربری</span>
          </span>
          <input id="login-username" name="username" type="text" required minLength={3} maxLength={40} autoComplete="username" autoCapitalize="none" spellCheck={false} value={username} onChange={e=>setUsername(e.target.value.toLowerCase())} dir="ltr" className="w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 text-left font-normal outline-none focus:border-[#17794F]" placeholder="username" />
        </label>
        <div>
          <label htmlFor="login-password" className="block text-sm font-bold">
            <span className="mb-2 inline-flex items-center gap-2">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                stroke="#e8604c"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M17 8c.788 1 1 2 1 3v1" />
                <path d="M9 11c0 -1.578 1.343 -3 3 -3s3 1.422 3 3v2" />
                <path d="M12 11v2" />
                <path d="M6 12v-1.397c-.006 -1.999 1.136 -3.849 2.993 -4.85a6.385 6.385 0 0 1 6.007 -.005" />
                <path d="M12 17v4" />
                <path d="M10 20l4 -2" />
                <path d="M10 18l4 2" />
                <path d="M5 17v4" />
                <path d="M3 20l4 -2" />
                <path d="M3 18l4 2" />
                <path d="M19 17v4" />
                <path d="M17 20l4 -2" />
                <path d="M17 18l4 2" />
              </svg>
              <span>گذرواژه</span>
            </span>
          </label>
          {mode === "signin" ? (
            <div className="mt-2 flex w-full min-w-0 items-center gap-2.5" dir="ltr">
              <CodeSlots
                id="login-password"
                value={password}
                onChange={(value) => { setPassword(value); setPasswordStatus("idle"); }}
                status={passwordStatus}
                length={6}
                mask={!showPassword}
                name="password"
                autoComplete="current-password"
                ariaLabel="گذرواژه"
                slotSize={42}
                gap={5}
                className="min-w-0 flex-1"
              />
              <button
                type="button"
                onClick={() => setShowPassword((visible) => !visible)}
                aria-label={showPassword ? "پنهان کردن رمز عبور" : "نمایش رمز عبور"}
                aria-pressed={showPassword}
                title={showPassword ? "پنهان کردن رمز" : "نمایش رمز"}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#1A3537]/10 bg-white text-[#17794F] transition hover:border-[#17794F]/35 hover:bg-[#F2F7F3] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#17794F]/30"
              >
                {showPassword ? <EyeOff aria-hidden="true" className="h-5 w-5" /> : <Eye aria-hidden="true" className="h-5 w-5" />}
              </button>
            </div>
          ) : (
            <>
              <input id="login-password" name="password" type="text" required inputMode="numeric" pattern="[0-9]{6}" minLength={6} maxLength={6} autoComplete="new-password" value={password} onChange={e=>setPassword(e.target.value.replace(/[^0-9]/g,"").slice(0,6))} dir="ltr" className="mt-2 w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 text-left tracking-[0.4em] font-normal outline-none focus:border-[#17794F]" placeholder="••••••" />
              <PasswordStrengthMeter value={password} />
            </>
          )}
        </div>
        
        <div className="flex items-center gap-2" dir="rtl">
          <button
            type="submit"
            disabled={busy}
            className="min-h-12 flex-1 rounded-xl bg-[#17794F] px-5 py-4 text-sm font-bold text-white transition hover:bg-[#125f3e] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#17794F]/20 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {busy ? "در حال بررسی…" : mode === "signin" ? "ورود به سامانه" : "ثبت درخواست"}
          </button>
          <Link
            href="/"
            aria-label="بازگشت به صفحه اصلی"
            title="بازگشت به صفحه اصلی"
            className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-[#D8E6DC] bg-white text-[#17794F] transition hover:border-[#17794F]/40 hover:bg-[#F2F7F3] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#17794F]/20"
          >
            <ArrowLeft size={20} strokeWidth={2} aria-hidden="true" />
          </Link>
        </div>
      </form>
      {mode === "signin" && (
        <div className="mt-5 text-center">
          <Link href="/forgot-password" className="inline-block text-xs font-bold text-[#17794F]">
            فراموشی رمز عبور؟ بازیابی از طریق ربات بله
          </Link>
        </div>
      )}
    </section>
  </main>;
}
