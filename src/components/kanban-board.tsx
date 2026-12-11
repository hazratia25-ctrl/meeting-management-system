"use client";

import { useState } from "react";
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

type MovableStatus = "assigned" | "in_progress";
type Props = {
  items: KanbanCard[];
  onMove: (actionId: string, newStatus: MovableStatus) => Promise<void>;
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

const movable = (status: string): status is MovableStatus => status === "assigned" || status === "in_progress";

export function KanbanBoard({ items, onMove }: Props) {
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const [movingId, setMovingId] = useState<string | null>(null);

  async function move(actionId: string, newStatus: MovableStatus) {
    if (movingId || !actionId) return;
    setMovingId(actionId);
    try {
      await onMove(actionId, newStatus);
    } finally {
      setMovingId(null);
      setDraggedId(null);
      setDropTarget(null);
    }
  }

  if (!items.length) return <EmptyState title="هنوز اقدامی ثبت نشده است" description="پس از ایجاد و ارجاع اقدامات، کارت‌ها در ستون‌های وضعیت نمایش داده می‌شوند." />;

  return (
    <div className="space-y-2" dir="rtl">
      <p className="text-[11px] leading-6 text-[#68756D]">برای جابه‌جایی، کارت را با ماوس به ستون دیگر بکشید؛ در تلفن همراه از فهرست تغییر وضعیت روی کارت استفاده کنید. فقط دو وضعیت اجرایی قابل جابه‌جایی‌اند و مراحل بررسی و تأیید نهایی محافظت شده‌اند.</p>
      <div className="overflow-x-auto pb-3">
        <div className="grid min-w-[1050px] grid-cols-5 gap-3">
          {columns.map((column) => {
            const cards = items.filter((item) => item.status === column.id);
            const canReceive = column.id === "assigned" || column.id === "in_progress";
            return (
              <section
                key={column.id}
                onDragOver={(event) => {
                  if (canReceive && draggedId) {
                    event.preventDefault();
                    setDropTarget(column.id);
                  }
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropTarget((current) => current === column.id ? null : current);
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const actionId = event.dataTransfer.getData("text/plain") || draggedId;
                  if (canReceive && actionId) void move(actionId, column.id as MovableStatus);
                }}
                className={`min-h-52 rounded-2xl p-3 transition-colors ${dropTarget === column.id ? "bg-[#F36241]/10 ring-2 ring-[#F36241]" : "bg-[#F5F7F4]"}`}
              >
                <header className="mb-3 flex items-center justify-between gap-2">
                  <h3 className="text-xs font-black text-[#1A3537]">{column.label}</h3>
                  <span className="rounded-full bg-white px-2 py-1 text-[10px] font-bold text-[#17794F]">{new Intl.NumberFormat("fa-IR").format(cards.length)}</span>
                </header>
                <div className="min-h-28 space-y-2">
                  {cards.length === 0 ? <p className="rounded-xl border border-dashed border-[#1A3537]/15 p-4 text-center text-[11px] text-[#818169]">موردی نیست</p> : cards.map((item) => {
                    const canMove = movable(item.status);
                    return (
                      <article
                        key={item.id}
                        draggable={canMove && movingId !== item.id}
                        onDragStart={(event) => {
                          if (!canMove) { event.preventDefault(); return; }
                          setDraggedId(item.id);
                          event.dataTransfer.effectAllowed = "move";
                          event.dataTransfer.setData("text/plain", item.id);
                        }}
                        onDragEnd={() => { setDraggedId(null); setDropTarget(null); }}
                        className={`rounded-xl border border-[#1A3537]/10 bg-white p-3 shadow-sm ${canMove ? "cursor-grab active:cursor-grabbing" : "cursor-default"} ${draggedId === item.id ? "opacity-50" : ""}`}
                      >
                        <div className="flex items-start gap-2">
                          {canMove && <span aria-hidden="true" className="mt-0.5 text-[#818169]">⠿</span>}
                          <p className="text-xs font-bold leading-6 text-[#1A3537]">{item.title}</p>
                        </div>
                        {item.meeting && <p className="mt-1 truncate text-[10px] text-[#818169]">{item.meeting}</p>}
                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[10px]">
                          <span className={item.priority === "urgent" ? "font-bold text-[#C34D32]" : "text-[#818169]"}>{priorities[item.priority] || item.priority}</span>
                          <span className="text-[#818169]">{dateLabel(item.dueAt)}</span>
                        </div>
                        {item.assignee && <p className="mt-2 border-t border-[#1A3537]/5 pt-2 text-[10px] text-[#68756D]">مسئول: {item.assignee}</p>}
                        {canMove ? (
                          <label className="mt-3 block border-t border-[#1A3537]/5 pt-2 text-[10px] text-[#68756D]">
                            تغییر وضعیت
                            <select
                              aria-label={`تغییر وضعیت ${item.title}`}
                              value={item.status}
                              disabled={movingId === item.id}
                              onChange={(event) => void move(item.id, event.target.value as MovableStatus)}
                              className="mt-1 w-full rounded-lg border border-[#1A3537]/10 bg-white px-2 py-2 text-xs text-[#1A3537] disabled:opacity-50"
                            >
                              <option value="assigned">ارجاع‌شده</option>
                              <option value="in_progress">در حال انجام</option>
                            </select>
                          </label>
                        ) : (
                          <p className="mt-3 border-t border-[#1A3537]/5 pt-2 text-[10px] text-[#818169]">تغییر از مسیر بررسی و تأیید رسمی انجام می‌شود.</p>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}
