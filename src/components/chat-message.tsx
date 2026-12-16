"use client";

type ChatMessageProps = {
  own: boolean;
  sender: string;
  body: string;
  time: string;
  showSender?: boolean;
};

export function ChatMessage({ own, sender, body, time, showSender = true }: ChatMessageProps) {
  const initial = sender.trim().charAt(0) || "؟";

  return (
    <div dir="rtl" className={`flex w-full items-end gap-2.5 ${own ? "justify-start" : "justify-end"}`}>
      {!own && (
        <div
          aria-hidden="true"
          className="mb-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#EDEFE2] text-xs font-black text-[#187A4F]"
        >
          {showSender ? initial : ""}
        </div>
      )}
      <div className={`flex min-w-0 max-w-[min(84%,560px)] flex-col ${own ? "items-start" : "items-end"}`}>
        {showSender && (
          <span className={`mb-1.5 px-1 text-[10px] font-bold ${own ? "text-[#187A4F]" : "text-[#6B7280]"}`}>
            {own ? "شما" : sender}
          </span>
        )}
        <div
          className={`rounded-2xl px-4 py-2.5 shadow-sm sm:px-4 ${own
            ? "rounded-br-md bg-[#187A4F] text-white"
            : "rounded-bl-md border border-[#1A3637]/[0.07] bg-white text-[#1A3637]"}`}
        >
          <p className="whitespace-pre-wrap break-words text-[13px] leading-7">{body}</p>
          <div className={`mt-1 flex items-center gap-1.5 text-[9px] ${own ? "justify-start text-white/65" : "justify-end text-[#6B7280]"}`}>
            <time>{time}</time>
            {own && (
              <svg aria-label="ارسال‌شده" viewBox="0 0 16 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                <path d="m1 6 3 3 6-6" />
                <path d="m6 8 2 2 7-7" />
              </svg>
            )}
          </div>
        </div>
      </div>
      {own && (
        <div
          aria-hidden="true"
          className="mb-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#187A4F]/10 text-xs font-black text-[#187A4F]"
        >
          {showSender ? initial : ""}
        </div>
      )}
    </div>
  );
}
