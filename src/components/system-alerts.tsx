"use client";

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Alert, type AlertVariant } from "@/components/ui/alert";

type NoticeInput = { message: string; title?: string; variant?: AlertVariant; durationMs?: number };
type ConfirmInput = { message: string; title?: string; confirmLabel?: string; cancelLabel?: string };
type AlertEntry = {
  id: number;
  message: string;
  title: string;
  variant: AlertVariant;
  confirm?: boolean;
  confirmLabel?: string;
  cancelLabel?: string;
};
type AlertContextValue = {
  notify: (input: NoticeInput) => void;
  confirm: (input: ConfirmInput) => Promise<boolean>;
};

const AlertContext = createContext<AlertContextValue | null>(null);

export function SystemAlertProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<AlertEntry[]>([]);
  const idRef = useRef(0);
  const timers = useRef(new Map<number, ReturnType<typeof setTimeout>>());
  const resolvers = useRef(new Map<number, (confirmed: boolean) => void>());

  const dismiss = useCallback((id: number, confirmed = false) => {
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
    const resolve = resolvers.current.get(id);
    if (resolve) {
      resolve(confirmed);
      resolvers.current.delete(id);
    }
    setItems((current) => current.filter((item) => item.id !== id));
  }, []);

  const notify = useCallback((input: NoticeInput) => {
    const id = ++idRef.current;
    const variant = input.variant ?? "info";
    setItems((current) => [
      ...current,
      {
        id,
        message: input.message,
        title: input.title ?? (
          variant === "success" ? "عملیات موفق" :
          variant === "warning" ? "توجه" :
          variant === "destructive" ? "خطا" : "اطلاع‌رسانی"
        ),
        variant,
      },
    ]);
    const defaultDuration = variant === "destructive" ? 8500 : 6000;
    timers.current.set(id, setTimeout(() => dismiss(id), input.durationMs ?? defaultDuration));
  }, [dismiss]);

  const confirm = useCallback((input: ConfirmInput) => new Promise<boolean>((resolve) => {
    const id = ++idRef.current;
    resolvers.current.set(id, resolve);
    setItems((current) => [
      ...current,
      {
        id,
        message: input.message,
        title: input.title ?? "تأیید عملیات",
        variant: "warning",
        confirm: true,
        confirmLabel: input.confirmLabel ?? "تأیید",
        cancelLabel: input.cancelLabel ?? "انصراف",
      },
    ]);
  }), []);

  return (
    <AlertContext.Provider value={{ notify, confirm }}>
      {children}
      <div className="pointer-events-none fixed inset-x-0 top-4 z-[200] flex max-h-[calc(100vh-2rem)] flex-col items-center gap-3 overflow-y-auto px-4 pb-2" aria-label="پیام‌های سامانه" dir="rtl">
        {items.map((item) => (
          <div key={item.id} className="pointer-events-auto w-full max-w-xl">
            <Alert variant={item.variant} title={item.title} onDismiss={() => dismiss(item.id, false)}>
              <p>{item.message}</p>
              {item.confirm && (
                <div className="mt-3 flex items-center gap-2">
                  <button type="button" onClick={() => dismiss(item.id, false)} className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-bold text-slate-600 transition hover:bg-slate-50">{item.cancelLabel}</button>
                  <button type="button" onClick={() => dismiss(item.id, true)} className="rounded-lg bg-[#17794F] px-4 py-2 text-xs font-bold text-white transition hover:bg-[#125f3e]">{item.confirmLabel}</button>
                </div>
              )}
            </Alert>
          </div>
        ))}
      </div>
    </AlertContext.Provider>
  );
}

export function useSystemAlerts() {
  const context = useContext(AlertContext);
  if (!context) throw new Error("useSystemAlerts باید داخل SystemAlertProvider استفاده شود.");
  return context;
}

/** Routes page errors and status messages into the central alert viewport. */
export function useAlertMessages() {
  const { notify, confirm } = useSystemAlerts();
  const [error, setErrorState] = useState("");
  const [message, setMessageState] = useState("");
  const setError = useCallback((value: string) => {
    setErrorState(value);
    if (value.trim()) notify({ message: value, title: "خطا", variant: "destructive" });
  }, [notify]);
  const setMessage = useCallback((value: string) => {
    setMessageState(value);
    if (value.trim()) notify({ message: value, title: "عملیات با موفقیت انجام شد", variant: "success" });
  }, [notify]);
  return { error, message, setError, setMessage, confirm, notify };
}
