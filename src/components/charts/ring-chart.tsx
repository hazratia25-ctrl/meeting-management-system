"use client";

import {
  createContext,
  isValidElement,
  cloneElement,
  Children,
  type ReactElement,
  type ReactNode,
  useContext,
} from "react";

export type RingData = {
  label: string;
  value: number;
  maxValue: number;
  color?: string;
};

type RingChartContextValue = {
  data: RingData[];
  size: number;
  strokeWidth: number;
  ringGap: number;
  baseInnerRadius: number;
  hoveredIndex: number | null;
  onHoverChange?: (index: number | null) => void;
  total: number;
};

const RingChartContext = createContext<RingChartContextValue | null>(null);
const LegendContext = createContext<{
  items: RingData[];
  hoveredIndex: number | null;
  onHoverChange?: (index: number | null) => void;
} | null>(null);
const LegendItemContext = createContext<{
  item: RingData;
  index: number;
  percentage: number;
  hovered: boolean;
} | null>(null);

const faNumber = (value: number) =>
  new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 1 }).format(value);

function useRingChart() {
  const value = useContext(RingChartContext);
  if (!value) throw new Error("اجزای نمودار حلقه‌ای باید داخل RingChart قرار بگیرند.");
  return value;
}
function useLegendItem() {
  const value = useContext(LegendItemContext);
  if (!value) throw new Error("این جزء باید داخل LegendItemComponent قرار بگیرد.");
  return value;
}

export function RingChart({
  data,
  size = 320,
  strokeWidth = 13,
  ringGap = 7,
  baseInnerRadius = 43,
  hoveredIndex,
  onHoverChange,
  children,
  className = "",
}: {
  data: RingData[];
  size?: number;
  strokeWidth?: number;
  ringGap?: number;
  baseInnerRadius?: number;
  hoveredIndex?: number | null;
  onHoverChange?: (index: number | null) => void;
  children: ReactNode;
  className?: string;
}) {
  const total = data.reduce((sum, item) => sum + Math.max(0, item.value), 0);
  const chartValue: RingChartContextValue = {
    data,
    size,
    strokeWidth,
    ringGap,
    baseInnerRadius,
    hoveredIndex: hoveredIndex ?? null,
    onHoverChange,
    total,
  };

  return (
    <RingChartContext.Provider value={chartValue}>
      <div className={`relative mx-auto shrink-0 ${className}`} style={{ width: size, height: size, maxWidth: "100%" }}>
        <svg viewBox={`0 0 ${size} ${size}`} width="100%" height="100%" role="img" aria-label="نمودار حلقه‌ای توزیع وضعیت‌ها">
          <g transform={`translate(${size / 2} ${size / 2}) rotate(-90)`}>
            {Children.toArray(children).filter((child) => isValidElement(child) && child.type === Ring)}
          </g>
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-12 text-center">
          {Children.toArray(children).find((child) => isValidElement(child) && child.type === RingCenter) || <RingCenter defaultLabel="مجموع" />}
        </div>
      </div>
    </RingChartContext.Provider>
  );
}

export function Ring({ index, animate = true }: { index: number; animate?: boolean }) {
  const { data, size, strokeWidth, ringGap, baseInnerRadius, hoveredIndex, onHoverChange } = useRingChart();
  const item = data[index];
  if (!item) return null;
  const count = Math.max(data.length, 1);
  const desiredOuter = baseInnerRadius + (count - 1) * (strokeWidth + ringGap) + strokeWidth;
  const scale = Math.min(1, (size / 2 - 9) / desiredOuter);
  const width = strokeWidth * scale;
  const radius = (baseInnerRadius + index * (strokeWidth + ringGap)) * scale + width / 2;
  const circumference = 2 * Math.PI * radius;
  const ratio = item.maxValue > 0 ? Math.min(1, Math.max(0, item.value / item.maxValue)) : 0;
  const active = hoveredIndex === index;
  const faded = hoveredIndex !== null && !active;

  return (
    <g
      onMouseEnter={() => onHoverChange?.(index)}
      onMouseLeave={() => onHoverChange?.(null)}
      onFocus={() => onHoverChange?.(index)}
      onBlur={() => onHoverChange?.(null)}
      tabIndex={0}
      role="img"
      aria-label={`${item.label}: ${faNumber(item.value)}`}
      style={{ cursor: "pointer", outline: "none" }}
    >
      <circle r={radius} fill="none" stroke="#E8EDE8" strokeWidth={width} />
      <circle
        r={radius}
        fill="none"
        stroke={item.color || "#17794F"}
        strokeWidth={width}
        strokeLinecap="round"
        strokeDasharray={circumference}
        strokeDashoffset={circumference * (1 - ratio)}
        opacity={faded ? 0.28 : 1}
        style={{
          transformOrigin: "center",
          transition: animate ? "stroke-dashoffset 900ms cubic-bezier(.2,.8,.2,1), opacity 180ms ease, stroke-width 180ms ease" : "none",
          filter: active ? `drop-shadow(0 0 4px ${item.color || "#17794F"}55)` : "none",
          strokeWidth: active ? width + 2 : width,
        }}
      />
    </g>
  );
}

export function RingCenter({ defaultLabel = "مجموع", formatValue = faNumber }: {
  defaultLabel?: string;
  formatValue?: (value: number) => string;
}) {
  const { data, total, hoveredIndex } = useRingChart();
  const active = hoveredIndex === null ? null : data[hoveredIndex];
  return (
    <>
      <span className="text-[26px] font-black leading-tight tabular-nums text-[#1A3537]">
        {formatValue(active ? active.value : total)}
      </span>
      <span className="mt-1 max-w-full truncate text-xs font-semibold text-[#68756D]">
        {active ? active.label : defaultLabel}
      </span>
    </>
  );
}

export function Legend({
  items,
  hoveredIndex,
  onHoverChange,
  title,
  children,
  className = "",
}: {
  items: RingData[];
  hoveredIndex?: number | null;
  onHoverChange?: (index: number | null) => void;
  title?: string;
  children: ReactElement;
  className?: string;
}) {
  return (
    <LegendContext.Provider value={{ items, hoveredIndex: hoveredIndex ?? null, onHoverChange }}>
      <div className={`flex min-w-0 flex-col gap-3 ${className}`}>
        {title && <h3 className="text-sm font-black text-[#1A3537]">{title}</h3>}
        {items.map((item, index) => {
          const percentage = item.maxValue > 0 ? (item.value / item.maxValue) * 100 : 0;
          return (
            <LegendItemContext.Provider
              key={item.label}
              value={{ item, index, percentage, hovered: hoveredIndex === index }}
            >
              {isValidElement(children) ? cloneElement(children) : null}
            </LegendItemContext.Provider>
          );
        })}
      </div>
    </LegendContext.Provider>
  );
}

export function LegendItemComponent({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  const item = useLegendItem();
  const legend = useContext(LegendContext);
  return (
    <div
      className={`group grid cursor-pointer grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 rounded-xl px-2 py-2 transition-colors hover:bg-[#F3F5F1] ${className}`}
      onMouseEnter={() => legend?.onHoverChange?.(item.index)}
      onMouseLeave={() => legend?.onHoverChange?.(null)}
      onFocus={() => legend?.onHoverChange?.(item.index)}
      onBlur={() => legend?.onHoverChange?.(null)}
      tabIndex={0}
      role="button"
      aria-label={item.item.label}
      style={{ opacity: legend?.hoveredIndex !== null && legend?.hoveredIndex !== item.index ? 0.48 : 1 }}
    >
      {children}
    </div>
  );
}

export function LegendMarker() {
  const { item } = useLegendItem();
  return <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: item.color || "#17794F" }} />;
}

export function LegendLabel() {
  const { item } = useLegendItem();
  return <span className="min-w-0 truncate text-xs font-semibold text-[#344B45]">{item.label}</span>;
}

export function LegendValue({ showPercentage = false }: { showPercentage?: boolean }) {
  const { item, percentage } = useLegendItem();
  return (
    <span className="whitespace-nowrap text-xs font-bold tabular-nums text-[#1A3537]">
      {faNumber(item.value)}{showPercentage ? ` · ${faNumber(percentage)}٪` : ""}
    </span>
  );
}

export function LegendProgress() {
  const { item, percentage } = useLegendItem();
  return (
    <div className="h-1.5 overflow-hidden rounded-full bg-[#E9EEE9]" aria-label={`سهم ${item.label}`}>
      <div
        className="h-full rounded-full transition-[width] duration-700 ease-out"
        style={{ width: `${Math.min(100, percentage)}%`, backgroundColor: item.color || "#17794F" }}
      />
    </div>
  );
}
