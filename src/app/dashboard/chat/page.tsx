"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";

type Contact = { user_id: string; full_name: string; username: string; role: string };
type Conversation = { id: string; kind: "direct" | "group"; title: string | null; is_system_room: boolean; created_at: string };
type Member = { conversation_id: string; user_id: string };
type Message = { id: string; conversation_id: string; sender_id: string; body: string; created_at: string };

const roleLabels: Record<string, string> = { director_general: "مدیرکل", responsible_expert: "کارشناس مسئول", followup_expert: "کارشناس پیگیری" };
const timeLabel = (value: string) => new Intl.DateTimeFormat("fa-IR", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Tehran" }).format(new Date(value));

export default function ChatPage() {
  const supabase = useMemo(() => createClient(), []);
  const activeConversationRef = useRef("");
  const [userId, setUserId] = useState("");
  const [myName, setMyName] = useState("من");
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [members, setMembers] = useState<Member[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  const contactById = useMemo(() => new Map(contacts.map((c) => [c.user_id, c])), [contacts]);
  const selected = conversations.find((c) => c.id === selectedId) || null;
  const conversationName = (conversation: Conversation) => {
    if (conversation.kind === "group") return conversation.title || "گفت‌وگوی عمومی";
    const other = members.find((m) => m.conversation_id === conversation.id && m.user_id !== userId);
    return (other && contactById.get(other.user_id)?.full_name) || "گفت‌وگوی خصوصی";
  };

  const loadConversations = useCallback(async () => {
    const [{ data: rooms, error: roomError }, { data: people, error: peopleError }, { data: memberRows, error: memberError }] = await Promise.all([
      supabase.from("chat_conversations").select("id,kind,title,is_system_room,created_at").order("created_at", { ascending: false }),
      supabase.rpc("chat_list_contacts"),
      supabase.from("chat_conversation_members").select("conversation_id,user_id"),
    ]);
    if (roomError || peopleError || memberError) {
      setError("دریافت فهرست گفت‌وگوها ممکن نشد. دسترسی پایگاه داده را بررسی کنید.");
      return;
    }
    const roomList = (rooms || []) as Conversation[];
    setConversations(roomList);
    setContacts((people || []) as Contact[]);
    setMembers((memberRows || []) as Member[]);
    setSelectedId((previous) => previous && roomList.some((r) => r.id === previous) ? previous : roomList.find((r) => r.is_system_room)?.id || roomList[0]?.id || "");
  }, [supabase]);

  useEffect(() => {
    let alive = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { window.location.href = "/login"; return; }
      const [{ data: profile }, { data: roleRows }] = await Promise.all([
        supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
        supabase.from("user_roles").select("role").eq("user_id", user.id).eq("is_active", true).limit(1),
      ]);
      if (!alive) return;
      if (!roleRows?.length) { setError("حساب شما نقش فعال ندارد و امکان استفاده از گفت‌وگو فراهم نیست."); setLoading(false); return; }
      setUserId(user.id);
      setMyName(profile?.full_name || "من");
      await loadConversations();
      if (alive) setLoading(false);
    })();
    return () => { alive = false; };
  }, [loadConversations, supabase]);

  const loadMessages = useCallback(async (conversationId: string) => {
    const { data, error: queryError } = await supabase.from("chat_messages").select("id,conversation_id,sender_id,body,created_at").eq("conversation_id", conversationId).order("created_at", { ascending: true }).limit(200);
    if (queryError) { if (activeConversationRef.current === conversationId) setError("بارگذاری پیام‌ها انجام نشد."); return; }
    if (activeConversationRef.current !== conversationId) return;
    setMessages((current) => {
      const existing = current.filter((message) => message.conversation_id === conversationId);
      const merged = new Map<string, Message>();
      for (const message of (data || []) as Message[]) merged.set(message.id, message);
      for (const message of existing) merged.set(message.id, message);
      return [...merged.values()].sort((a,b) => a.created_at.localeCompare(b.created_at));
    });
  }, [supabase]);

  useEffect(() => {
    if (!selectedId) { activeConversationRef.current = ""; setMessages([]); return; }
    activeConversationRef.current = selectedId;
    setMessages([]);
    void loadMessages(selectedId);
    const channel = supabase.channel("chat-room-" + selectedId)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: "conversation_id=eq." + selectedId }, (payload) => {
        const incoming = payload.new as Message;
        setMessages((current) => current.some((m) => m.id === incoming.id) ? current : [...current, incoming]);
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [selectedId, loadMessages, supabase]);

  async function openPrivateChat(otherUserId: string) {
    setError("");
    const { data, error: rpcError } = await supabase.rpc("chat_create_direct_conversation", { p_other_user_id: otherUserId });
    if (rpcError || !data) { setError(rpcError?.message || "ایجاد گفت‌وگوی خصوصی ممکن نشد."); return; }
    await loadConversations();
    setSelectedId(data as string);
  }

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || !selectedId || sending) return;
    setSending(true);
    setError("");
    const { error: insertError } = await supabase.from("chat_messages").insert({ conversation_id: selectedId, sender_id: userId, body });
    if (insertError) setError("ارسال پیام انجام نشد. لطفاً اتصال و دسترسی خود را بررسی کنید.");
    else { setDraft(""); await loadMessages(selectedId); }
    setSending(false);
  }

  if (loading) return <div className="rounded-2xl bg-white p-12 text-center text-sm text-[#818169]">در حال بارگذاری گفت‌وگوها…</div>;

  return <div className="space-y-5">
    <div><h1 className="text-2xl font-black">گفت‌وگوهای سازمانی</h1><p className="mt-2 text-sm leading-7 text-[#818169]">ارتباط خصوصی با مدیرکل و کارشناسان یا مشارکت در گفت‌وگوی عمومی کارکنان.</p></div>
    {error && <div role="alert" className="rounded-xl bg-[#F36241]/10 px-4 py-3 text-sm text-[#9A3E2A]">{error}</div>}
    <div className="grid min-h-[650px] overflow-hidden rounded-3xl border border-[#1A3537]/10 bg-white shadow-sm lg:grid-cols-[290px_minmax(0,1fr)]">
      <aside className="border-b border-[#1A3537]/10 bg-[#F8F8F1] lg:border-b-0 lg:border-l">
        <div className="border-b border-[#1A3537]/10 p-4"><h2 className="font-black">گفت‌وگوها</h2><p className="mt-1 text-[11px] text-[#818169]">اتاق عمومی و پیام‌های خصوصی</p></div>
        <div className="max-h-[270px] space-y-1 overflow-y-auto p-3 lg:max-h-[340px]">
          {conversations.map((room) => <button key={room.id} onClick={() => setSelectedId(room.id)} className={`w-full rounded-xl p-3 text-right transition ${selectedId === room.id ? "bg-[#1A3537] text-white" : "hover:bg-[#EEEFE3]"}`}>
            <span className="flex items-center gap-2"><span className={`flex h-9 w-9 items-center justify-center rounded-xl text-lg ${selectedId === room.id ? "bg-white/10" : "bg-[#EEEFE3] text-[#17794F]"}`}>{room.kind === "group" ? "◎" : "◉"}</span><span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold">{conversationName(room)}</span><span className={`mt-1 block text-[10px] ${selectedId === room.id ? "text-white/60" : "text-[#818169]"}`}>{room.kind === "group" ? "اتاق مشترک کارکنان" : "گفت‌وگوی خصوصی"}</span></span></span>
          </button>)}
          {conversations.length === 0 && <p className="p-3 text-xs leading-6 text-[#818169]">اتاق گفت‌وگو در دسترس نیست.</p>}
        </div>
        <div className="border-t border-[#1A3537]/10 p-4"><h3 className="text-xs font-black">شروع گفت‌وگوی خصوصی</h3><p className="mt-1 text-[10px] text-[#818169]">یکی از همکاران را انتخاب کنید.</p></div>
        <div className="max-h-[260px] space-y-1 overflow-y-auto px-3 pb-4">
          {contacts.map((person) => <button key={person.user_id} onClick={() => void openPrivateChat(person.user_id)} className="flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-right transition hover:bg-[#EEEFE3]">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#17794F]/10 text-xs font-black text-[#17794F]">{person.full_name.slice(0,1)}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold">{person.full_name}</span><span className="mt-1 block text-[10px] text-[#818169]">{roleLabels[person.role] || "کاربر"}</span></span>
            <span className="text-xs text-[#17794F]">پیام</span>
          </button>)}
          {contacts.length === 0 && <p className="px-3 text-[11px] text-[#818169]">همکار فعال دیگری ثبت نشده است.</p>}
        </div>
      </aside>

      <section className="flex min-h-[560px] flex-col">
        {selected ? <>
          <header className="flex items-center gap-3 border-b border-[#1A3537]/10 px-5 py-4">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#EEEFE3] text-lg text-[#17794F]">{selected.kind === "group" ? "◎" : "◉"}</span>
            <div><h2 className="text-sm font-black">{conversationName(selected)}</h2><p className="mt-1 text-[10px] text-[#818169]">{selected.kind === "group" ? "پیام‌ها برای همه اعضای فعال اتاق عمومی قابل مشاهده است." : "این گفت‌وگو فقط برای دو طرف قابل مشاهده است."}</p></div>
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto bg-[#FFFAF0]/60 p-4 sm:p-6">
            {messages.length === 0 ? <div className="flex h-full min-h-[300px] items-center justify-center"><div className="text-center"><div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EEEFE3] text-2xl text-[#17794F]">◌</div><p className="mt-4 text-sm font-bold">هنوز پیامی ارسال نشده است</p><p className="mt-2 text-xs text-[#818169]">می‌توانید گفت‌وگو را آغاز کنید.</p></div></div> : messages.map((message) => {
              const own = message.sender_id === userId;
              const sender = own ? myName : (contactById.get(message.sender_id)?.full_name || "همکار");
              return <div key={message.id} className={`flex ${own ? "justify-start" : "justify-end"}`}>
                <div className={`max-w-[85%] rounded-2xl px-4 py-3 shadow-sm sm:max-w-[75%] ${own ? "rounded-tr-sm bg-[#17794F] text-white" : "rounded-tl-sm border border-[#1A3537]/5 bg-white text-[#1A3537]"}`}>
                  {!own && <p className="mb-1 text-[10px] font-black text-[#17794F]">{sender}</p>}
                  <p className="whitespace-pre-wrap break-words text-sm leading-7">{message.body}</p>
                  <p className={`mt-1 text-left text-[9px] ${own ? "text-white/60" : "text-[#818169]"}`}>{timeLabel(message.created_at)}</p>
                </div>
              </div>;
            })}
          </div>
          <form onSubmit={sendMessage} className="flex items-end gap-2 border-t border-[#1A3537]/10 bg-white p-3 sm:p-4">
            <textarea value={draft} onChange={(event) => setDraft(event.target.value)} rows={2} maxLength={4000} placeholder="پیام خود را بنویسید…" className="max-h-36 min-h-12 flex-1 resize-y rounded-2xl border border-[#1A3537]/10 bg-[#FFFAF0] px-4 py-3 text-sm outline-none transition placeholder:text-[#818169]/70 focus:border-[#17794F]" />
            <button type="submit" disabled={!draft.trim() || sending} className="h-12 shrink-0 rounded-2xl bg-[#17794F] px-5 text-sm font-bold text-white transition hover:bg-[#1A3537] disabled:cursor-not-allowed disabled:opacity-40">{sending ? "…" : "ارسال"}</button>
          </form>
        </> : <div className="flex flex-1 items-center justify-center p-8 text-center"><div><p className="font-black">گفت‌وگویی انتخاب نشده است</p><p className="mt-2 text-xs text-[#818169]">از فهرست سمت راست، اتاق عمومی یا یک همکار را انتخاب کنید.</p></div></div>}
      </section>
    </div>
    <p className="text-[11px] leading-6 text-[#818169]">پیام‌ها به‌صورت زنده به‌روزرسانی می‌شوند. دسترسی به هر گفت‌وگو بر اساس عضویت کاربر و سیاست‌های امنیتی پایگاه داده کنترل می‌شود.</p>
  </div>;
}
