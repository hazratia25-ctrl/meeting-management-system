"use client";

type Props = { value: string; className?: string };

export default function PasswordStrengthMeter({ value, className = "" }: Props) {
  let score = 0;
  if (value.length > 4) score++;
  if (value.length > 8) score++;
  if (/[0-9]/.test(value)) score++;
  if (/[^a-zA-Z0-9]/.test(value)) score++;
  const isCompleteSixDigitPin = /^\\d{6}$/.test(value);
  score = isCompleteSixDigitPin ? 4 : Math.min(score, 4);

  const labels = ["قدرت رمز", "ضعیف", "متوسط", "خوب", "قوی"];
  const displayLabel = isCompleteSixDigitPin ? "تکمیل‌شده" : labels[score];
  const color = score === 1 ? "#D94B45" : score >= 2 && score <= 3 ? "#D99A27" : score === 4 ? "#17794F" : "#8A948E";

  return (
    <div className={`mt-3 space-y-2 ${className}`} dir="rtl" aria-live="polite">
      <div className="flex gap-1.5" data-score={score}>
        {[0, 1, 2, 3].map((index) => (
          <span
            key={index}
            className="h-[5px] min-w-0 flex-1 rounded-full"
            style={{
              backgroundColor: index < score ? color : "#E8ECE8",
              transform: index < score ? "scaleX(1)" : "scaleX(0.0)",
              transformOrigin: "right",
              transition: "transform 350ms cubic-bezier(0.34, 1.56, 0.64, 1), background-color 200ms ease",
            }}
          />
        ))}
      </div>
      <div className="flex items-center justify-between text-[11px]">
        <span className="text-[#818169]">قدرت گذرواژه</span>
        <span className="font-semibold" style={{ color }}>{value.length ? displayLabel : labels[0]}</span>
      </div>
    </div>
  );
}
