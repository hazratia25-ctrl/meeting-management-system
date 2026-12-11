"use client";

import { EmptyState } from "@/components/ui/empty-state";

export type KanbanCard = {
  id: string;
  title: string;
  description?: string;
  status: string;
  priority: string;
  dueAt?: string | null;
  meeting?: string;
  assignee?: string;
};

const columns = [
  { id: "assigned", label: "ارجاع‌شده" },
  { id: "in_progress", label: "در حال انجام" },
  { id: "returned", label: "برگشت برای اصلاح" },
  { id: "submitted_for_review", label: "در انتظار بررسی" },
  { id: "completed", label: "تکمیل‌شده" },
];

const priorities: Record<string, string> = { urgent: "فوری", high: "بالا", normal: "عادی", low: "پایین" };

function dateLabel(value?: string | null) {
  if (!value) return "بدون مهلت";
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", { dateStyle: "medium", timeZone: "Asia/Tehran" }).format(new Date(value));
}

/** Read-only status board: workflow transitions remain controlled by the review RPCs. */
export function KanbanBoard({ items }: { items: KanbanCard[] }) {
  if (!items.length) return <EmptyState title="هنوز اقدامی ثبت نشده است" description="پس از ایجاد و ارجاع اقدامات، کارت‌ها در ستون‌های وضعیت نمایش داده می‌شوند." />;
  return (
    <div className="overflow-x-auto pb-3" dir="rtl">
      <div className="grid min-w-[1050px] grid-cols-5 gap-3">
        {columns.map((column) => {
          const cards = items.filter((item) => item.status === column.id);
          return (
            <section key={column.id} className="min-h-52 rounded-2xl bg-[#F5F7F4] p-3">
              <header className="mb-3 flex items-center justify-between gap-2">
                <h3 className="text-xs font-black text-[#1A3537]">{column.label}</h3>
                <span className="rounded-full bg-white px-2 py-1 text-[10px] font-bold text-[#17794F]">{new Intl.NumberFormat("fa-IR").format(cards.length)}</span>
              </header>
              <div className="space-y-2">
                {cards.length === 0 ? <p className="rounded-xl border border-dashed border-[#1A3537]/15 p-4 text-center text-[11px] text-[#818169]">موردی نیست</p> : cards.map((item) => (
                  <article key={item.id} className="rounded-xl border border-[#1A3537]/10 bg-white p-3 shadow-sm">
                    <p className="text-xs font-bold leading-6 text-[#1A3537]">{item.title}</p>
                    {item.meeting && <p className="mt-1 truncate text-[10px] text-[#818169]">{item.meeting}</p>}
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                      <span className={item.priority === "urgent" ? "font-bold text-[#C34D32]" : "text-[#818169]"}>{priorities[item.priority] || item.priority}</span>
                      <span className="text-[#818169]">{dateLabel(item.dueAt)}</span>
                    </div>
                    {item.assignee && <p className="mt-2 border-t border-[#1A3537]/5 pt-2 text-[10px] text-[#68756D]">مسئول: {item.assignee}</p>}
                  </article>
                ))}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}
