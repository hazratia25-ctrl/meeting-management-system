"use client";

import type { ReactNode } from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Info,
  X,
  type LucideIcon,
} from "lucide-react";

export type AlertVariant = "info" | "success" | "warning" | "destructive";

type AlertProps = {
  variant?: AlertVariant;
  title: string;
  children: ReactNode;
  icon?: LucideIcon;
  onDismiss?: () => void;
};

const styles: Record<AlertVariant, { frame: string; icon: string; Icon: LucideIcon }> = {
  info: { frame: "border-sky-200 bg-white text-slate-800", icon: "bg-sky-50 text-sky-700", Icon: Info },
  success: { frame: "border-emerald-200 bg-white text-slate-800", icon: "bg-emerald-50 text-emerald-700", Icon: CheckCircle2 },
  warning: { frame: "border-amber-200 bg-white text-slate-800", icon: "bg-amber-50 text-amber-700", Icon: AlertTriangle },
  destructive: { frame: "border-red-200 bg-white text-slate-800", icon: "bg-red-50 text-red-700", Icon: AlertCircle },
};

/** VibeFarsi-compatible alert with info, success, warning and destructive variants. */
export function Alert({ variant = "info", title, children, icon, onDismiss }: AlertProps) {
  const style = styles[variant];
  const Icon = icon ?? style.Icon;
  return (
    <section
      role={variant === "destructive" ? "alert" : "status"}
      aria-live={variant === "destructive" ? "assertive" : "polite"}
      className={`flex w-full items-start gap-3 rounded-2xl border px-4 py-3.5 text-right shadow-[0_14px_42px_-18px_rgba(26,53,55,0.36)] backdrop-blur-xl ${style.frame}`}
      dir="rtl"
    >
      <span className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${style.icon}`}>
        <Icon size={19} strokeWidth={2} aria-hidden="true" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-extrabold leading-6">{title}</p>
        <div className="mt-1 text-[13px] leading-7 text-slate-600">{children}</div>
      </div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} aria-label="بستن پیام" className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#17794F]">
          <X size={17} />
        </button>
      )}
    </section>
  );
}
