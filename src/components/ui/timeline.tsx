import { cn } from "@/lib/utils";
import { formatJalali } from "@/lib/jalali";

export interface TimelineItem {
  date: Date | string;
  title: React.ReactNode;
  description?: React.ReactNode;
}

/** خط زمان راست‌چین با تاریخ شمسی و نشانگر رویداد فعال. */
export function Timeline({
  items,
  activeIndex = items.length - 1,
  className,
}: {
  items: TimelineItem[];
  activeIndex?: number;
  className?: string;
}) {
  if (!items.length) return null;

  return (
    <ol
      dir="rtl"
      aria-label="سوابق گردش کار"
      className={cn("relative space-y-4 border-s border-border ps-5", className)}
    >
      {items.map((item, index) => {
        const isActive = index === activeIndex;
        const dateLabel =
          item.date instanceof Date ? formatJalali(item.date) : item.date;

        return (
          <li key={index} className="relative min-w-0">
            <span
              aria-hidden="true"
              className={cn(
                "absolute -start-[25px] top-1.5 size-2.5 rounded-full border-2 border-background transition-colors duration-200 motion-reduce:transition-none",
                isActive ? "bg-primary" : "bg-muted-foreground/50",
              )}
            />
            <p
              className="break-words text-sm font-medium leading-6 text-foreground"
              aria-current={isActive ? "step" : undefined}
            >
              {item.title}
            </p>
            <time className="mt-0.5 block text-xs text-muted-foreground">
              {dateLabel}
            </time>
            {item.description && (
              <p className="mt-1 break-words text-xs leading-6 text-muted-foreground">
                {item.description}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
