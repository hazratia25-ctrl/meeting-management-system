import type { CSSProperties } from "react";

type DotsBackgroundProps = { size?: number };

/** Subtle dotted background with a downward fade, matching the VibeFarsi dots pattern. */
export function DotsBackground({ size = 22 }: DotsBackgroundProps) {
  const style: CSSProperties = {
    backgroundImage: "radial-gradient(circle, rgba(26,53,55,0.075) 0.9px, transparent 1.15px)",
    backgroundSize: `${size}px ${size}px`,
    WebkitMaskImage: "linear-gradient(to bottom, black 0%, rgba(0,0,0,0.78) 58%, transparent 100%)",
    maskImage: "linear-gradient(to bottom, black 0%, rgba(0,0,0,0.78) 58%, transparent 100%)",
  };
  return <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-0 opacity-55" style={style} />;
}
