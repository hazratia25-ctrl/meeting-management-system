"use client";

import { useAlertMessages } from "@/components/system-alerts";
import Link from "next/link";
import CodeSlots from "@/components/CodeSlots";
import PasswordStrengthMeter from "@/components/PasswordStrengthMeter";
import { Eye, EyeOff } from "lucide-react";
import { FormEvent, useState, type ReactNode } from "react";

type ApiResult = { ok?: boolean; error?: string; message?: string };

async function callRecovery(payload: Record<string, string>): Promise<ApiResult> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("تنظیمات اتصال سامانه کامل نیست.");
  const response = await fetch(url + "/functions/v1/bale-account", {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: key },
    body: JSON.stringify(payload),
  });
  const result = await response.json() as ApiResult;
  if (!response.ok) throw new Error(result.error || "درخواست انجام نشد.");
  return result;
}

function UsernameIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#e8604c" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
  );
}

function RecoveryCodeIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#e8604c" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 17v4" />
      <path d="M10 20l4 -2" />
      <path d="M10 18l4 2" />
      <path d="M5 17v4" />
      <path d="M3 20l4 -2" />
      <path d="M3 18l4 2" />
      <path d="M19 17v4" />
      <path d="M17 20l4 -2" />
      <path d="M17 18l4 2" />
      <path d="M7 14v-8a2 2 0 0 1 2 -2h6a2 2 0 0 1 2 2v8" />
      <path d="M11 5h2" />
      <path d="M12 17v.01" />
    </svg>
  );
}

function PasswordIcon() {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#e8604c" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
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
  );
}

function FieldHeading({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <span className="mb-2 inline-flex items-center gap-2">
      {icon}
      <span>{children}</span>
    </span>
  );
}

function PasswordVisibilityButton({
  visible,
  onClick,
  label,
  position = "absolute",
}: {
  visible: boolean;
  onClick: () => void;
  label: string;
  position?: "absolute" | "inline";
}) {
  const actionLabel = (visible ? "پنهان کردن " : "نمایش ") + label;
  const placement = position === "inline"
    ? "inline-flex h-10 w-10 shrink-0"
    : "absolute inset-y-0 right-3 my-auto inline-flex h-9 w-9";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={actionLabel}
      aria-pressed={visible}
      title={actionLabel}
      className={placement + " items-center justify-center rounded-lg text-[#E8604C] transition hover:bg-[#FFF2EE] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#E8604C]/35"}
    >
      {visible ? <EyeOff aria-hidden="true" className="h-5 w-5" /> : <Eye aria-hidden="true" className="h-5 w-5" />}
    </button>
  );
}

export default function ForgotPasswordPage() {
  const [username, setUsername] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showCode, setShowCode] = useState(false);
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
      setShowCode(false); setShowNewPassword(false); setShowConfirmPassword(false);
    } catch (e) { setError(e instanceof Error ? e.message : "خطای پیش‌بینی‌نشده رخ داد."); }
    finally { setBusy(false); }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-5 py-12">
      <section className="w-full max-w-md rounded-3xl border border-[#1A3537]/10 bg-white p-8 shadow-xl shadow-[#1A3537]/5 sm:p-10">
        <Link href="/login" className="text-sm font-bold text-[#17794F]">← بازگشت به ورود</Link>
        <p className="mt-8 text-sm font-bold text-[#17794F]">بازیابی حساب</p>
        <h1 className="mt-2 text-2xl font-black text-[#1A3537]">بازیابی رمز عبور</h1>
        <p className="mt-3 text-sm leading-7 text-[#6B7280]">کد یک‌بارمصرف به گفت‌وگوی تأییدشده شما در ربات بله ارسال می‌شود. کد ده دقیقه اعتبار دارد.</p>

        {!sent ? (
          <form onSubmit={requestCode} className="mt-6 space-y-5">
            <label htmlFor="recovery-username" className="block text-sm font-bold">
              <FieldHeading icon={<UsernameIcon />}>نام کاربری</FieldHeading>
              <input
                id="recovery-username"
                required
                minLength={3}
                maxLength={40}
                autoComplete="username"
                value={username}
                onChange={(event) => setUsername(event.target.value.toLowerCase())}
                dir="ltr"
                className="w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 text-left font-normal outline-none transition focus:border-[#E8604C] focus:ring-2 focus:ring-[#E8604C]/15"
              />
            </label>
            <button disabled={busy} className="w-full rounded-xl bg-[#17794F] px-5 py-4 text-sm font-bold text-white disabled:opacity-50">
              {busy ? "در حال ارسال درخواست…" : "ارسال کد به ربات بله"}
            </button>
          </form>
        ) : (
          <form onSubmit={complete} className="mt-6 space-y-5">
            <div>
              <label htmlFor="recovery-code" className="block text-sm font-bold">
                <FieldHeading icon={<RecoveryCodeIcon />}>کد دریافت‌شده</FieldHeading>
              </label>
              <div className="mt-2 flex w-full min-w-0 items-center gap-2.5" dir="ltr">
                <CodeSlots
                  id="recovery-code"
                  value={code}
                  onChange={setCode}
                  length={6}
                  mask={!showCode}
                  name="recovery-code"
                  autoComplete="one-time-code"
                  ariaLabel="کد دریافت‌شده از بله"
                  slotSize={42}
                  gap={5}
                  accent="coral"
                  className="min-w-0 flex-1"
                />
                <PasswordVisibilityButton
                  visible={showCode}
                  onClick={() => setShowCode((visible) => !visible)}
                  label="کد دریافت‌شده"
                  position="inline"
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-bold" htmlFor="recovery-new-password">
                <FieldHeading icon={<PasswordIcon />}>رمز عبور جدید</FieldHeading>
              </label>
              <div className="relative mt-2">
                <input
                  id="recovery-new-password"
                  required
                  type={showNewPassword ? "text" : "password"}
                  autoComplete="new-password"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={password}
                  onChange={(event) => setPassword(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  dir="ltr"
                  className="w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 pr-20 text-center font-normal tracking-[0.5em] outline-none transition focus:border-[#E8604C] focus:ring-2 focus:ring-[#E8604C]/15"
                />
                <PasswordVisibilityButton
                  visible={showNewPassword}
                  onClick={() => setShowNewPassword((visible) => !visible)}
                  label="رمز عبور جدید"
                />
              </div>
              <PasswordStrengthMeter value={password} />
            </div>

            <div>
              <label className="block text-sm font-bold" htmlFor="recovery-confirm-password">
                <FieldHeading icon={<PasswordIcon />}>تکرار رمز عبور</FieldHeading>
              </label>
              <div className="relative mt-2">
                <input
                  id="recovery-confirm-password"
                  required
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  inputMode="numeric"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value.replace(/\D/g, "").slice(0, 6))}
                  dir="ltr"
                  className="w-full rounded-xl border border-[#1A3537]/15 px-4 py-3 pr-20 text-center font-normal tracking-[0.5em] outline-none transition focus:border-[#E8604C] focus:ring-2 focus:ring-[#E8604C]/15"
                />
                <PasswordVisibilityButton
                  visible={showConfirmPassword}
                  onClick={() => setShowConfirmPassword((visible) => !visible)}
                  label="تکرار رمز عبور"
                />
              </div>
            </div>

            <button disabled={busy} className="w-full rounded-xl bg-[#17794F] px-5 py-4 text-sm font-bold text-white disabled:opacity-50">
              {busy ? "در حال تغییر رمز…" : "تأیید کد و تغییر رمز"}
            </button>
            <button
              type="button"
              onClick={() => { setSent(false); setCode(""); setShowCode(false); setError(""); setMessage(""); }}
              className="w-full text-xs font-bold text-[#818169]"
            >
              درخواست کد تازه
            </button>
          </form>
        )}
        <p className="mt-6 text-xs leading-6 text-[#818169]">برای بازیابی، حساب بله باید پیش‌تر از داخل سامانه به‌صورت تأییدشده متصل شده باشد. پاسخ سامانه وجود یا عدم وجود نام کاربری را افشا نمی‌کند.</p>
      </section>
    </main>
  );
}
