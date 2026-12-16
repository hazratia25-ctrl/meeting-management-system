"use client";

import { motion, useReducedMotion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";

type BlurTextProps = {
  text: string;
  className?: string;
  effect?: "blur" | "zoom" | "tilt" | "focus" | "drift";
  animateBy?: "words" | "letters";
  direction?: "top" | "bottom" | "left" | "right";
  staggerFrom?: "start" | "center" | "end" | "random";
  trigger?: "view" | "load" | "hover" | "click";
  delay?: number;
  stepDuration?: number;
  blur?: number;
  distance?: number;
};

const directions = {
  top: { x: 0, y: -1 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

export default function BlurText({
  text,
  className = "",
  effect = "blur",
  animateBy = "words",
  direction = "top",
  staggerFrom = "start",
  trigger = "view",
  delay = 100,
  stepDuration = 0.65,
  blur = 9,
  distance = 24,
}: BlurTextProps) {
  const root = useRef<HTMLSpanElement>(null);
  const [active, setActive] = useState(trigger === "load");
  const reduceMotion = useReducedMotion();
  const pieces = useMemo(() => {
    if (animateBy === "letters") return Array.from(text);
    return text.split(/(\s+)/);
  }, [animateBy, text]);

  useEffect(() => {
    if (trigger !== "view" || active || !root.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setActive(true);
          observer.disconnect();
        }
      },
      { threshold: 0.15, rootMargin: "0px 0px -30px 0px" },
    );
    observer.observe(root.current);
    return () => observer.disconnect();
  }, [active, trigger]);

  const vector = directions[direction];
  const initial = reduceMotion
    ? { opacity: 1, filter: "blur(0px)", x: 0, y: 0, scale: 1, rotateX: 0 }
    : {
        opacity: 0,
        filter: `blur(${blur}px)`,
        x: vector.x * distance,
        y: vector.y * distance,
        scale: effect === "zoom" ? 1.12 : effect === "focus" ? 0.96 : 1,
        rotateX: effect === "tilt" ? 18 : 0,
      };

  const visible = {
    opacity: 1,
    filter: "blur(0px)",
    x: 0,
    y: 0,
    scale: 1,
    rotateX: 0,
  };

  const ordered = pieces.map((piece, index) => ({ piece, index }));
  const middle = (pieces.length - 1) / 2;
  const orderedIndices = ordered.map(({ index }) => {
    if (staggerFrom === "end") return pieces.length - index - 1;
    if (staggerFrom === "center") return Math.abs(index - middle);
    return index;
  });
  const maxRank = Math.max(0, ...orderedIndices);

  return (
    <span ref={root} className={className} aria-label={text}>
      <span className="sr-only">{text}</span>
      <span aria-hidden="true">
        {pieces.map((piece, index) => {
          const rank =
            staggerFrom === "center"
              ? Math.abs(index - middle)
              : staggerFrom === "end"
                ? pieces.length - index - 1
                : index;
          const customDelay =
            staggerFrom === "random"
              ? ((index * 7 + text.length * 3) % Math.max(1, pieces.length))
              : rank;
          return (
            <motion.span
              key={`${index}-${piece}`}
              initial={initial}
              animate={active || trigger === "hover" || trigger === "click" ? visible : initial}
              whileHover={trigger === "hover" ? visible : undefined}
              whileTap={trigger === "click" ? visible : undefined}
              transition={{
                duration: stepDuration,
                delay: (trigger === "hover" || trigger === "click" ? 0 : customDelay * delay / 1000),
                ease: [0.22, 1, 0.36, 1],
              }}
              style={{ display: "inline-block", whiteSpace: "pre" }}
            >
              {piece}
            </motion.span>
          );
        })}
      </span>
    </span>
  );
}
