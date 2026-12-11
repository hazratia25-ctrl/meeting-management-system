"use client";

export type GanttTask = { id: string; title: string; startAt: string; dueAt: string | null; status: string };

const faDate = (date: Date) => new Intl.DateTimeFormat("fa-IR-u-ca-persian", { month: "short", day: "numeric", timeZone: "Asia/Tehran" }).format(date);

/** Compact read-only Gantt timeline based on creation and due timestamps. */
export function GanttChart({ tasks }: { tasks: GanttTask[] }) {
  if (!tasks.length) return <p className="rounded-xl border border-dashed p-6 text-center text-sm text-[#818169]">برای نمایش زمان‌بندی، ابتدا اقدام ثبت کنید.</p>;
  const today = new Date();
  const starts = tasks.map((task) => new Date(task.startAt).getTime());
  const ends = tasks.map((task) => task.dueAt ? new Date(task.dueAt).getTime() : today.getTime());
  const min = Math.min(...starts, today.getTime());
  const max = Math.max(...ends, today.getTime() + 86_400_000);
  const span = Math.max(max - min, 86_400_000);
  return (
    <div className="overflow-x-auto rounded-2xl border border-[#1A3537]/10 bg-white p-4" dir="rtl">
      <div className="mb-4 flex justify-between text-[10px] text-[#818169]"><span>{faDate(new Date(max))}</span><span>بازه زمانی اقدامات</span><span>{faDate(new Date(min))}</span></div>
      <div className="min-w-[620px] space-y-3">
        {tasks.map((task) => {
          const start = new Date(task.startAt).getTime();
          const end = task.dueAt ? new Date(task.dueAt).getTime() : Math.max(start + 86_400_000, today.getTime());
          const right = Math.max(0, Math.min(100, ((max - end) / span) * 100));
          const width = Math.max(1.5, Math.min(100 - right, ((end - start) / span) * 100));
          const late = !!task.dueAt && end < today.getTime() && task.status !== "completed";
          return (
            <div key={task.id} className="grid grid-cols-[minmax(150px,220px)_1fr] items-center gap-4">
              <div className="min-w-0"><p className="truncate text-xs font-bold text-[#1A3537]">{task.title}</p><p className="mt-1 text-[10px] text-[#818169]">{task.dueAt ? faDate(new Date(task.dueAt)) : "بدون مهلت"}</p></div>
              <div className="relative h-7 rounded-lg bg-[#F1F3EE]">
                <div className={`absolute top-1 h-5 rounded-md ${late ? "bg-[#F36241]" : task.status === "completed" ? "bg-[#17794F]" : "bg-[#1A3537]"}`} style={{ right: `${right}%`, width: `${width}%` }} title={task.title} />
              </div>
            </div>
          );
        })}
      </div>
      <p className="mt-4 text-[10px] text-[#818169]">نوار مرجانی نشان‌دهنده مهلت گذشته و اقدام تکمیل‌نشده است.</p>
    </div>
  );
}
