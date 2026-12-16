"use client";

import { useEffect, useId, useMemo, useState } from "react";

type SparklineProps = {
  data: number[];
  color?: string;
  height?: number;
  label: string;
};

export function MiniLineSparkline({
  data,
  color = "#17794F",
  height = 42,
  label,
}: SparklineProps) {
  const [revealed, setRevealed] = useState(false);
  const gradientId = useId().replace(/:/g, "");
  const areaId = `${gradientId}-area`;
  const points = useMemo(() => {
    const values = data.length ? data : [0, 0];
    const min = Math.min(...values);
    const max = Math.max(...values);
    const range = max - min || 1;
    const width = 116;
    const top = 5;
    const bottom = height - 5;
    return values.map((value, index) => ({
      x: values.length === 1 ? width / 2 : 3 + (index / (values.length - 1)) * 110,
      y: bottom - ((value - min) / range) * (bottom - top),
    }));
  }, [data, height]);
  const path = points.map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`).join(" ");

  useEffect(() => {
    setRevealed(false);
    const frame = window.requestAnimationFrame(() => setRevealed(true));
    return () => window.cancelAnimationFrame(frame);
  }, [path]);

  return (
    <svg
      viewBox={`0 0 122 ${height}`}
      className="block w-full overflow-visible"
      style={{ height }}
      role="img"
      aria-label={label}
    >
      <defs>
        <linearGradient id={areaId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity=".28" />
          <stop offset="100%" stopColor={color} stopOpacity=".015" />
        </linearGradient>
        <linearGradient id={gradientId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor={color} stopOpacity=".45" />
          <stop offset="100%" stopColor={color} stopOpacity="1" />
        </linearGradient>
      </defs>
      <path
        d={`${path} L ${points[points.length - 1].x} ${height - 2} L ${points[0].x} ${height - 2} Z`}
        fill={`url(#${areaId})`}
        stroke="none"
        opacity={revealed ? 1 : 0}
        style={{ transition: "opacity 700ms ease" }}
      />
      <path
        d={path}
        fill="none"
        stroke={`url(#${gradientId})`}
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
        pathLength={1}
        strokeDasharray={1}
        strokeDashoffset={revealed ? 0 : 1}
        style={{
          transition: "stroke-dashoffset 1050ms cubic-bezier(.22,.8,.25,1)",
          filter: `drop-shadow(0 2px 3px ${color}25)`,
        }}
      />
      {points.length > 0 && (
        <>
          <circle
            cx={points[points.length - 1].x}
            cy={points[points.length - 1].y}
            r="4"
            fill={color}
            opacity={revealed ? 1 : 0}
            style={{ transition: "opacity 300ms ease 650ms" }}
          />
          <circle
            cx={points[points.length - 1].x}
            cy={points[points.length - 1].y}
            r="7"
            fill={color}
            opacity={revealed ? 0.14 : 0}
            style={{ transition: "opacity 300ms ease 650ms" }}
          />
        </>
      )}
    </svg>
  );
}
