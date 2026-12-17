import { useId, type ReactNode } from "react";
import { cn, faPercent } from "@/lib/utils";

export interface ProgressProps {
  value: number;
  max?: number;
  label?: ReactNode;
  showValue?: boolean;
  size?: "sm" | "md";
  className?: string;
}

/** نوار پیشرفت راست‌چین با نمایش درصد و ارقام فارسی. */
export function Progress({
  value,
  max = 100,
  label,
  showValue = false,
  size = "md",
  className,
}: ProgressProps) {
  const labelId = useId();
  const safeMax = Number.isFinite(max) && max > 0 ? max : 100;
  const safeValue = Number.isFinite(value)
    ? Math.min(safeMax, Math.max(0, value))
    : 0;
  const percentage = (safeValue / safeMax) * 100;

  return (
    <div dir="rtl" className={cn("w-full space-y-1.5", className)}>
      {(label || showValue) && (
        <div className="flex items-center justify-between gap-3 text-xs">
          {label ? (
            <span id={labelId} className="min-w-0 text-foreground">
              {label}
            </span>
          ) : (
            <span className="sr-only">پیشرفت</span>
          )}
          {showValue && (
            <span className="shrink-0 tabular-nums text-muted-foreground">
              {faPercent(percentage)}
            </span>
          )}
        </div>
      )}

      <div
        role="progressbar"
        aria-label={label ? undefined : "پیشرفت"}
        aria-labelledby={label ? labelId : undefined}
        aria-valuemin={0}
        aria-valuemax={safeMax}
        aria-valuenow={safeValue}
        aria-valuetext={faPercent(percentage)}
        tabIndex={0}
        className={cn(
          "w-full overflow-hidden rounded-full bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          size === "sm" ? "h-1.5" : "h-2",
        )}
      >
        <div
          aria-hidden="true"
          className="h-full rounded-full bg-primary transition-[width] duration-200 ease-out motion-reduce:transition-none"
          style={{ width: `${percentage}%` }}
        />
      </div>
    </div>
  );
}

/*
نمونه استفاده:

<Progress
  value={uploadProgress}
  label="در حال بارگذاری تصویر"
  showValue
  size="md"
/>
*/
