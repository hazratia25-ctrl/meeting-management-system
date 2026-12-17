"use client";

import { useAlertMessages } from "@/components/system-alerts";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/client";
import { ChatMessage } from "@/components/chat-message";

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
  const [roomSearch, setRoomSearch] = useState("");
  const [contactSearch, setContactSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const { setError } = useAlertMessages();

  const contactById = useMemo(() => new Map(contacts.map((c) => [c.user_id, c])), [contacts]);
  const selected = conversations.find((c) => c.id === selectedId) || null;
  const conversationName = (conversation: Conversation) => {
    if (conversation.kind === "group") return conversation.title || "گفت‌وگوی عمومی";
    const other = members.find((m) => m.conversation_id === conversation.id && m.user_id !== userId);
    return (other && contactById.get(other.user_id)?.full_name) || "گفت‌وگوی خصوصی";
  };
  const normalizedRoomSearch = roomSearch.trim().toLocaleLowerCase("fa");
  const normalizedContactSearch = contactSearch.trim().toLocaleLowerCase("fa");
  const visibleConversations = conversations.filter((room) => conversationName(room).toLocaleLowerCase("fa").includes(normalizedRoomSearch));
  const visibleContacts = contacts.filter((person) => person.full_name.toLocaleLowerCase("fa").includes(normalizedContactSearch) || (roleLabels[person.role] || "کاربر").toLocaleLowerCase("fa").includes(normalizedContactSearch));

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
    let listChannel: ReturnType<typeof supabase.channel> | undefined;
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
      listChannel = supabase.channel("chat-list-" + user.id)
        .on("postgres_changes", { event: "*", schema: "public", table: "chat_conversations" }, () => void loadConversations())
        .on("postgres_changes", { event: "*", schema: "public", table: "chat_conversation_members" }, () => void loadConversations())
        .subscribe();
      await loadConversations();
      if (alive) setLoading(false);
    })();
    return () => { alive = false; if (listChannel) void supabase.removeChannel(listChannel); };
  }, [loadConversations, supabase]);

  const loadMessages = useCallback(async (conversationId: string): Promise<boolean> => {
    const { data, error: queryError } = await supabase.from("chat_messages").select("id,conversation_id,sender_id,body,created_at").eq("conversation_id", conversationId).order("created_at", { ascending: true }).limit(200);
    if (queryError) { if (activeConversationRef.current === conversationId) setError("بارگذاری پیام‌ها انجام نشد."); return false; }
    if (activeConversationRef.current !== conversationId) return false;
    setMessages((current) => {
      const existing = current.filter((message) => message.conversation_id === conversationId);
      const merged = new Map<string, Message>();
      for (const message of (data || []) as Message[]) merged.set(message.id, message);
      for (const message of existing) merged.set(message.id, message);
      return [...merged.values()].sort((a,b) => a.created_at.localeCompare(b.created_at));
    });
    return true;
  }, [supabase]);

  const markConversationRead = useCallback(async (conversationId: string) => {
    const { error } = await supabase.rpc("chat_mark_conversation_read", { p_conversation_id: conversationId });
    if (!error) window.dispatchEvent(new Event("unread-indicators-refresh"));
  }, [supabase]);

  useEffect(() => {
    if (!selectedId) { activeConversationRef.current = ""; setMessages([]); return; }
    activeConversationRef.current = selectedId;
    setMessages([]);
    void loadMessages(selectedId).then((loaded) => {
      if (loaded && activeConversationRef.current === selectedId) void markConversationRead(selectedId);
    });
    const channel = supabase.channel("chat-room-" + selectedId)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "chat_messages", filter: "conversation_id=eq." + selectedId }, (payload) => {
        const incoming = payload.new as Message;
        setMessages((current) => current.some((m) => m.id === incoming.id) ? current : [...current, incoming]);
        if (incoming.sender_id !== userId && activeConversationRef.current === selectedId) {
          void markConversationRead(selectedId);
        }
      })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [selectedId, loadMessages, markConversationRead, supabase, userId]);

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
    <section className="relative overflow-hidden rounded-[28px] border border-[#187A4F]/10 bg-gradient-to-l from-[#EAF3ED] via-white to-[#F8FAF7] p-5 shadow-sm sm:p-7">
      <div className="pointer-events-none absolute -left-12 -top-16 h-48 w-48 rounded-full bg-[#187A4F]/[0.06]" />
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="max-w-2xl">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-[#187A4F]/15 bg-white/80 px-3 py-1.5 text-[10px] font-bold text-[#187A4F]"><span className="h-2 w-2 rounded-full bg-[#187A4F]" /> ارتباطات داخلی کارا</div>
          <h1 className="text-2xl font-black tracking-tight text-[#1A3637] sm:text-[28px]">گفت‌وگوهای سازمانی</h1>
          <p className="mt-2 text-xs leading-7 text-[#596B62] sm:text-sm">ارتباط مستقیم با همکاران و تبادل پیام در فضای مشترک کارکنان؛ با به‌روزرسانی بلادرنگ.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:min-w-[220px]">
          <div className="rounded-2xl border border-white bg-white/85 p-3"><span className="block text-[10px] text-[#6B7280]">گفت‌وگوها</span><strong className="mt-1 block text-xl font-black tabular-nums text-[#1A3637]">{conversations.length}</strong></div>
          <div className="rounded-2xl border border-white bg-white/85 p-3"><span className="block text-[10px] text-[#6B7280]">همکاران</span><strong className="mt-1 block text-xl font-black tabular-nums text-[#1A3637]">{contacts.length}</strong></div>
        </div>
      </div>
    </section>
    <div className="grid min-h-[680px] overflow-hidden rounded-[28px] border border-[#1A3637]/10 bg-white shadow-[0_12px_40px_rgba(26,54,55,0.06)] lg:grid-cols-[310px_minmax(0,1fr)]">
      <aside className="border-b border-[#1A3537]/10 bg-[#F8F8F1] lg:border-b-0 lg:border-l">
        <div className="border-b border-[#1A3637]/[0.08] p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2"><h2 className="text-sm font-black text-[#1A3637]">فهرست گفت‌وگوها</h2><span className="rounded-full bg-[#187A4F]/10 px-2.5 py-1 text-[10px] font-bold text-[#187A4F]">{conversations.length} اتاق</span></div>
          <p className="mt-1 text-[10px] text-[#6B7280]">اتاق عمومی و پیام‌های خصوصی</p>
          <label className="mt-3 block"><span className="sr-only">جست‌وجوی گفت‌وگوها</span><input value={roomSearch} onChange={e=>setRoomSearch(e.target.value)} placeholder="جست‌وجوی گفت‌وگو…" className="w-full rounded-xl border border-[#1A3637]/10 bg-[#F8FAF7] px-3 py-2.5 text-xs outline-none transition placeholder:text-[#89938C] focus:border-[#187A4F] focus:ring-4 focus:ring-[#187A4F]/10"/></label>
        </div>
        <div className="max-h-[260px] space-y-1 overflow-y-auto p-3 lg:max-h-[350px]">
          {visibleConversations.map((room) => <button key={room.id} onClick={() => setSelectedId(room.id)} className={`w-full rounded-xl p-3 text-right transition ${selectedId === room.id ? "bg-[#1A3537] text-white" : "hover:bg-[#EEEFE3]"}`}>
            <span className="flex items-center gap-2"><span className={`flex h-9 w-9 items-center justify-center rounded-xl text-lg ${selectedId === room.id ? "bg-white/10" : "bg-[#EEEFE3] text-[#17794F]"}`}>{room.kind === "group" ? <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg> : <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/></svg>}</span><span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold">{conversationName(room)}</span><span className={`mt-1 block text-[10px] ${selectedId === room.id ? "text-white/60" : "text-[#818169]"}`}>{room.kind === "group" ? "اتاق مشترک کارکنان" : "گفت‌وگوی خصوصی"}</span></span></span>
          </button>)}
          {visibleConversations.length === 0 && <p className="p-3 text-xs leading-6 text-[#6B7280]">{conversations.length ? "گفت‌وگویی با این عنوان پیدا نشد." : "اتاق گفت‌وگو در دسترس نیست."}</p>}
        </div>
        <div className="border-t border-[#1A3637]/[0.08] bg-white p-4"><div className="flex items-center justify-between"><h3 className="text-xs font-black text-[#1A3637]">همکاران</h3><span className="text-[10px] text-[#6B7280]">{contacts.length} نفر</span></div><p className="mt-1 text-[10px] text-[#6B7280]">برای آغاز گفت‌وگوی خصوصی انتخاب کنید.</p><label className="mt-3 block"><span className="sr-only">جست‌وجوی همکاران</span><input value={contactSearch} onChange={e=>setContactSearch(e.target.value)} placeholder="جست‌وجوی نام یا سمت…" className="w-full rounded-xl border border-[#1A3637]/10 bg-[#F8FAF7] px-3 py-2.5 text-xs outline-none transition focus:border-[#187A4F] focus:ring-2 focus:ring-[#187A4F]/10"/></label></div>
        <div className="max-h-[260px] space-y-1 overflow-y-auto px-3 pb-4">
          {visibleContacts.map((person) => <button key={person.user_id} onClick={() => void openPrivateChat(person.user_id)} className="group flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-right transition hover:bg-[#EEEFE3]">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#17794F]/10 text-xs font-black text-[#17794F]">{person.full_name.slice(0,1)}</span>
            <span className="min-w-0 flex-1"><span className="block truncate text-xs font-bold">{person.full_name}</span><span className="mt-1 block text-[10px] text-[#818169]">{roleLabels[person.role] || "کاربر"}</span></span>
            <span aria-hidden="true" className="flex h-8 w-8 items-center justify-center rounded-xl text-[#17794F] transition group-hover:bg-white"><svg viewBox="0 0 24 24" className="h-[18px] w-[18px]" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-5.5a9 9 0 0 1-.9-4A8.5 8.5 0 0 1 12.5 3H13a8.5 8.5 0 0 1 8 8z"/></svg></span>
          </button>)}
          {visibleContacts.length === 0 && <p className="px-3 text-[11px] text-[#6B7280]">{contacts.length ? "همکاری با این مشخصات پیدا نشد." : "همکار فعال دیگری ثبت نشده است."}</p>}
        </div>
      </aside>

      <section className="flex min-h-[560px] min-w-0 flex-col bg-white">
        {selected ? <>
          <header className="flex items-center gap-3 border-b border-[#1A3637]/[0.08] bg-white px-4 py-4 sm:px-6 sm:py-5">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-[#EEEFE3] text-lg text-[#17794F]">{selected.kind === "group" ? <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg> : <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4"/><path d="M5 21v-2a7 7 0 0 1 14 0v2"/></svg>}</span>
            <div className="min-w-0 flex-1"><h2 className="truncate text-sm font-black text-[#1A3637]">{conversationName(selected)}</h2><p className="mt-1 text-[10px] text-[#6B7280]">{selected.kind === "group" ? "پیام‌ها برای همه اعضای فعال اتاق عمومی قابل مشاهده است." : "این گفت‌وگو فقط برای دو طرف قابل مشاهده است."}</p></div><span className="hidden shrink-0 items-center gap-1.5 rounded-full bg-[#EAF3ED] px-3 py-1.5 text-[10px] font-bold text-[#187A4F] sm:inline-flex"><span className="h-1.5 w-1.5 rounded-full bg-[#187A4F]"/> بلادرنگ</span>
          </header>
          <div aria-live="polite" aria-relevant="additions" className="flex-1 space-y-3 overflow-y-auto bg-[radial-gradient(#DDE8DF_0.7px,transparent_0.7px)] [background-size:18px_18px] bg-[#F8FAF8] p-4 sm:p-6">
            {messages.length === 0 ? <div className="flex h-full min-h-[300px] items-center justify-center"><div className="text-center"><div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[#EEEFE3] text-[#17794F]"><svg viewBox="0 0 24 24" aria-hidden="true" className="h-7 w-7" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 9 9 0 0 1-4-.9L3 21l1.9-5.5a9 9 0 0 1-.9-4A8.5 8.5 0 0 1 12.5 3H13a8.5 8.5 0 0 1 8 8z"/><path d="M8 12h.01M12 12h.01M16 12h.01"/></svg></div><p className="mt-4 text-sm font-bold">هنوز پیامی ارسال نشده است</p><p className="mt-2 text-xs text-[#818169]">می‌توانید گفت‌وگو را آغاز کنید.</p></div></div> : messages.map((message, index) => {
              const own = message.sender_id === userId;
              const sender = own ? myName : (contactById.get(message.sender_id)?.full_name || "همکار");
              const previous = messages[index - 1];
              const showSender = !previous || previous.sender_id !== message.sender_id;
              return (
                <div key={message.id} className={index > 0 && showSender ? "pt-3" : ""}>
                  <ChatMessage own={own} sender={sender} body={message.body} time={timeLabel(message.created_at)} showSender={showSender} />
                </div>
              );
            })}
          </div>
          <form onSubmit={sendMessage} dir="rtl" className="border-t border-[#1A3637]/[0.08] bg-white p-3 sm:p-5">
            <div className="flex items-end gap-2 rounded-[22px] border border-[#1A3637]/10 bg-[#F8FAF7] p-2 transition focus-within:border-[#187A4F]/50 focus-within:bg-white focus-within:shadow-[0_0_0_3px_rgba(24,122,79,0.07)]">
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" && !event.shiftKey) {
                    event.preventDefault();
                    event.currentTarget.form?.requestSubmit();
                  }
                }}
                rows={2}
                maxLength={4000}
                placeholder="پیام خود را بنویسید…"
                aria-label="متن پیام"
                className="max-h-36 min-h-[48px] min-w-0 flex-1 resize-y bg-transparent px-3 py-2.5 text-[13px] leading-6 text-[#1A3637] outline-none placeholder:text-[#6B7280]/75"
              />
              <button
                type="submit"
                aria-label="ارسال پیام"
                title="ارسال پیام"
                disabled={!draft.trim() || sending}
                className="flex h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-2xl bg-[#187A4F] px-4 text-white shadow-sm transition hover:bg-[#1A3637] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#187A4F]/20 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {sending ? (
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5 animate-spin" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 3a9 9 0 1 0 9 9"/></svg>
                ) : (
                  <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/></svg>
                )}
                <span className="text-xs font-bold">ارسال</span>
              </button>
            </div>
            <p className="mt-2 px-2 text-[10px] text-[#6B7280]">برای ارسال سریع Enter و برای رفتن به خط بعد Shift + Enter را بزنید.</p>
          </form>
        </> : <div className="flex flex-1 items-center justify-center p-8 text-center"><div><p className="font-black">گفت‌وگویی انتخاب نشده است</p><p className="mt-2 text-xs text-[#818169]">از فهرست سمت راست، اتاق عمومی یا یک همکار را انتخاب کنید.</p></div></div>}
      </section>
    </div>
  </div>;
}
