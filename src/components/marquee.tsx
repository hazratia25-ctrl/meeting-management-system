"use client";

import { useEffect, useRef, useState } from "react";

type MarqueeProps = {
  text: string;
  className?: string;
  speed?: number;
};

export default function Marquee({ text, className = "", speed = 34 }: MarqueeProps) {
  const viewportRef = useRef<HTMLSpanElement>(null);
  const contentRef = useRef<HTMLSpanElement>(null);
  const [overflowing, setOverflowing] = useState(false);

  useEffect(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content) return;

    const measure = () => {
      const next = content.getBoundingClientRect().width > viewport.clientWidth + 1;
      setOverflowing((current) => current === next ? current : next);
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    observer.observe(content);
    return () => observer.disconnect();
  }, [text]);

  const duration = Math.max(8, (text.length * 9) / Math.max(speed, 1));

  return (
    <span
      ref={viewportRef}
      dir="ltr"
      tabIndex={overflowing ? 0 : undefined}
      role={overflowing ? "group" : undefined}
      aria-label={overflowing ? text : undefined}
      className={`kara-marquee-viewport ${overflowing ? "kara-marquee-overflow" : ""} ${className}`}
    >
      <span className="kara-marquee-track" style={{ animationDuration: `${duration}s` }}>
        <span ref={contentRef} dir="rtl" className="kara-marquee-content">{text}</span>
        {overflowing && (
          <span dir="rtl" aria-hidden="true" className="kara-marquee-content">{text}</span>
        )}
      </span>
    </span>
  );
}
