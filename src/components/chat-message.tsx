"use client";

export function ChatMessage({ own, sender, body, time }: { own: boolean; sender: string; body: string; time: string }) {
  return (
    <div className={`flex ${own ? "justify-start" : "justify-end"}`}>
      <article className={`max-w-[85%] rounded-2xl px-4 py-3 shadow-sm sm:max-w-[75%] ${own ? "rounded-tr-sm bg-[#17794F] text-white" : "rounded-tl-sm border border-[#1A3537]/5 bg-white text-[#1A3537]"}`}>
        {!own && <p className="mb-1 text-[10px] font-black text-[#17794F]">{sender}</p>}
        <p className="whitespace-pre-wrap break-words text-sm leading-7">{body}</p>
        <p className={`mt-1 text-left text-[9px] ${own ? "text-white/60" : "text-[#818169]"}`}>{time}</p>
      </article>
    </div>
  );
}
