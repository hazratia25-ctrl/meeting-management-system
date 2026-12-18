"use client";

import { useAlertMessages } from "@/components/system-alerts";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { DateRangePicker, type DateRange } from "@/components/ui/date-range-picker";
import { createWorkbookXlsx, type WorkbookSheet } from "@/lib/xlsx";

type Meeting = { id:string; meeting_date:string; start_time:string; end_time:string|null; subject:string; location:string|null; description:string|null; status:string; cancellation_reason:string|null; postponement_reason:string|null };
type Guest = { meeting_id:string; guest_name:string; organization:string|null; position:string|null };
type Action = { id:string; meeting_id:string; title:string; description:string; created_at:string; due_at:string|null; priority:string; status:string };
type Assignment = { action_id:string; assignee_id:string; is_current:boolean };
type Profile = { id:string; full_name:string };
type Report = { action_id:string; report_text:string; progress_percent:number|null; review_status:string; submitted_at:string };
const statusLabels:Record<string,string>={pending_approval:"در انتظار تأیید",returned_for_revision:"برگشت برای اصلاح",scheduled:"برنامه‌ریزی‌شده",in_progress:"در حال برگزاری",completed:"برگزارشده",in_follow_up:"در حال پیگیری",closed:"خاتمه‌یافته",cancelled:"لغوشده",postponed:"به تعویق افتاده",rejected:"ردشده"};
const actionStatusLabels:Record<string,string>={assigned:"ارجاع‌شده",in_progress:"در حال انجام",returned:"برگشت برای اصلاح",submitted_for_review:"در انتظار بررسی نهایی",completed:"تکمیل‌شده"};
const priorityLabels:Record<string,string>={urgent:"فوری",high:"بالا",normal:"عادی",low:"پایین"};
const reportStatusLabels:Record<string,string>={pending:"در انتظار بررسی",approved:"تأییدشده",returned:"برگشت برای اصلاح"};
const faNumber=(value:number)=>new Intl.NumberFormat("fa-IR").format(value);
const dateLabel=(value:string)=>new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"long",timeZone:"UTC"}).format(new Date(value+"T12:00:00Z"));
const dateTimeLabel=(value:string)=>new Intl.DateTimeFormat("fa-IR-u-ca-persian",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Tehran"}).format(new Date(value));
const shortTime=(value:string|null)=>value?value.slice(0,5):"ثبت نشده";

function IconFileTypePdf() {
 return <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#e8604c" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
  <path d="M14 3v4a1 1 0 0 0 1 1h4" />
  <path d="M5 12v-7a2 2 0 0 1 2 -2h7l5 5v4" />
  <path d="M5 18h1.5a1.5 1.5 0 0 0 0 -3h-1.5v6" />
  <path d="M17 18h2" />
  <path d="M20 15h-3v6" />
  <path d="M11 15v6h1a2 2 0 0 0 2 -2v-2a2 2 0 0 0 -2 -2h-1" />
 </svg>;
}

function IconFileTypeXls() {
 return <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#e8604c" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
  <path d="M14 3v4a1 1 0 0 0 1 1h4" />
  <path d="M5 12v-7a2 2 0 0 1 2 -2h7l5 5v4" />
  <path d="M4 15l4 6" />
  <path d="M4 21l4 -6" />
  <path d="M17 20.25c0 .414 .336 .75 .75 .75h1.25a1 1 0 0 0 1 -1v-1a1 1 0 0 0 -1 -1h-1a1 1 0 0 1 -1 -1v-1a1 1 0 0 1 1 -1h1.25a.75 .75 0 0 1 .75 .75" />
  <path d="M11 15v6h3" />
 </svg>;
}

function IconFileTypeCsv() {
 return <svg aria-hidden="true" xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#e8604c" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
  <path d="M14 3v4a1 1 0 0 0 1 1h4" />
  <path d="M5 12v-7a2 2 0 0 1 2 -2h7l5 5v4" />
  <path d="M7 16.5a1.5 1.5 0 0 0 -3 0v3a1.5 1.5 0 0 0 3 0" />
  <path d="M10 20.25c0 .414 .336 .75 .75 .75h1.25a1 1 0 0 0 1 -1v-1a1 1 0 0 0 -1 -1h-1a1 1 0 0 1 -1 -1v-1a1 1 0 0 1 1 -1h1.25a.75 .75 0 0 1 .75 .75" />
  <path d="M16 15l2 6l2 -6" />
 </svg>;
}

export default function ExportsPage(){
 const [helpOpen,setHelpOpen]=useState(false);
 const router=useRouter();
 const [rows,setRows]=useState<Meeting[]>([]);
 const [guests,setGuests]=useState<Guest[]>([]);
 const [actions,setActions]=useState<Action[]>([]);
 const [assignments,setAssignments]=useState<Assignment[]>([]);
 const [profiles,setProfiles]=useState<Record<string,string>>({});
 const [reports,setReports]=useState<Record<string,Report>>({});
 const [dateRange,setDateRange]=useState<DateRange>({from:null,to:null});
 const [previewOpen,setPreviewOpen]=useState(false);
 const [status,setStatus]=useState("all");
 const [loading,setLoading]=useState(true);
 const {setError,setMessage}=useAlertMessages();
 const [busy,setBusy]=useState(false);

 const load=useCallback(async()=>{
  const supabase=createClient();
  const {data:{user}}=await supabase.auth.getUser();
  if(!user){router.replace("/login");return;}
  const {data:roles}=await supabase.from("user_roles").select("role").eq("user_id",user.id).eq("is_active",true);
  if(!roles?.some(x=>x.role==="director_general")){setError("گزارش‌گیری و خروجی اطلاعات فقط برای مدیرکل مجاز است.");setLoading(false);return;}
  const meetingRows:Meeting[]=[];
  for(let offset=0;;offset+=500){
   const {data,error}=await supabase.from("meetings").select("id,meeting_date,start_time,end_time,subject,location,description,status,cancellation_reason,postponement_reason").order("meeting_date",{ascending:false}).range(offset,offset+499);
   if(error){setError("دریافت کامل جلسات برای گزارش‌گیری ممکن نشد.");setLoading(false);return;}
   const page=(data||[]) as Meeting[];meetingRows.push(...page);if(page.length<500)break;
  }
  const ids=meetingRows.map(x=>x.id), guestRows:Guest[]=[], actionRows:Action[]=[];
  for(let i=0;i<ids.length;i+=100){
   const batch=ids.slice(i,i+100);
   for(let offset=0;;offset+=500){
    const [{data:g,error:ge},{data:a,error:ae}]=await Promise.all([
     supabase.from("meeting_guests").select("meeting_id,guest_name,organization,position").in("meeting_id",batch).range(offset,offset+499),
     supabase.from("actions").select("id,meeting_id,title,description,created_at,due_at,priority,status").in("meeting_id",batch).range(offset,offset+499)
    ]);
    if(ge||ae){setError("دریافت مهمانان یا اقدامات مرتبط برای گزارش‌گیری ممکن نشد.");setLoading(false);return;}
    guestRows.push(...((g||[]) as Guest[]));actionRows.push(...((a||[]) as Action[]));
    if((g?.length??0)<500&&(a?.length??0)<500)break;
   }
  }
  const actionIds=actionRows.map(x=>x.id), assignmentRows:Assignment[]=[], reportRows:Report[]=[];
  for(let i=0;i<actionIds.length;i+=100){
   const batch=actionIds.slice(i,i+100);
   const [{data:as,error:ase},{data:rp,error:rpe}]=await Promise.all([
    supabase.from("action_assignments").select("action_id,assignee_id,is_current").in("action_id",batch).eq("is_current",true),
    supabase.from("action_reports").select("action_id,report_text,progress_percent,review_status,submitted_at").in("action_id",batch).order("submitted_at",{ascending:false})
   ]);
   if(ase||rpe){setError("دریافت مسئولان یا گزارش پیشرفت اقدامات ممکن نشد.");setLoading(false);return;}
   assignmentRows.push(...((as||[]) as Assignment[]));reportRows.push(...((rp||[]) as Report[]));
  }
  const userIds=[...new Set(assignmentRows.map(x=>x.assignee_id))];
  const people:Profile[]=[];
  for(let i=0;i<userIds.length;i+=100){
   const {data,error}=await supabase.from("profiles").select("id,full_name").in("id",userIds.slice(i,i+100));
   if(error){setError("دریافت نام مسئولان اقدامات ممکن نشد.");setLoading(false);return;}
   people.push(...((data||[]) as Profile[]));
  }
  const latestReports:Record<string,Report>={};
  for(const report of reportRows){if(!latestReports[report.action_id])latestReports[report.action_id]=report;}
  setRows(meetingRows);setGuests(guestRows);setActions(actionRows);setAssignments(assignmentRows);
  setProfiles(Object.fromEntries(people.map(x=>[x.id,x.full_name])));setReports(latestReports);setLoading(false);
 },[router,setError]);

 useEffect(()=>{void load();},[load]);
 const toISODate=(date:Date|null)=>date?[date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-"):"";
 const from=toISODate(dateRange.from),to=toISODate(dateRange.to);
 const filtered=useMemo(()=>rows.filter(row=>(!from||row.meeting_date>=from)&&(!to||row.meeting_date<=to)&&(status==="all"||row.status===status)),[rows,from,to,status]);
 const filteredIds=new Set(filtered.map(x=>x.id));
 const visibleGuests=guests.filter(x=>filteredIds.has(x.meeting_id));
 const visibleActions=actions.filter(x=>filteredIds.has(x.meeting_id));
  const assigneeByAction=useMemo(()=>Object.fromEntries(assignments.map(x=>[x.action_id,profiles[x.assignee_id]||"نامشخص"])),[assignments,profiles]);

 async function logExport(format:"xlsx"|"csv"|"pdf"){
  const supabase=createClient();const {data:{user}}=await supabase.auth.getUser();
  if(!user){router.replace("/login");return false;}
  const {error}=await supabase.from("export_logs").insert({exported_by:user.id,export_format:format,filters:{from:from||null,to:to||null,status},row_count:filtered.length});
  if(error){setError("ثبت سابقه خروجی ممکن نشد؛ برای حفظ ثبت رویداد، خروجی انجام نشد.");return false;}return true;
 }
 function sheets():WorkbookSheet[]{
  const excelTitle="سامانه سامان‌دهی و مدیریت جلسات";
  const excelSubtitle=`گزارش جامع برنامه جلسات | ${dateRangeText} | تعداد جلسات: ${faNumber(filtered.length)} | مهمانان: ${faNumber(visibleGuests.length)} | اقدامات و مصوبات: ${faNumber(visibleActions.length)}`;
  const headers=["تاریخ جلسه","ساعت شروع","ساعت پایان","موضوع جلسه","مکان برگزاری","وضعیت جلسه","توضیحات و دلایل","نام مهمانان","سازمان مهمانان","سمت مهمانان","عنوان اقدامات و مصوبات","شرح اقدامات","مسئولان پیگیری","مهلت اقدامات","اولویت اقدامات","وضعیت اقدامات","درصد پیشرفت","آخرین گزارش پیشرفت","وضعیت بررسی گزارش"];
  const widths=[18,13,13,34,24,20,42,30,28,24,34,42,25,22,14,20,16,42,20];
  const rows=filtered.map(m=>{
   const gs=visibleGuests.filter(g=>g.meeting_id===m.id);
   const acts=visibleActions.filter(x=>x.meeting_id===m.id);
   const notes=[m.description&&"شرح جلسه: "+m.description,m.cancellation_reason&&"دلیل لغو: "+m.cancellation_reason,m.postponement_reason&&"دلیل تعویق: "+m.postponement_reason].filter((note): note is string => Boolean(note));
   const joined=(values:readonly string[])=>values.length?values.join("\n"):"—";
   return [
    dateLabel(m.meeting_date),shortTime(m.start_time),shortTime(m.end_time),m.subject,m.location||"—",statusLabels[m.status]||"وضعیت نامشخص",joined(notes),
    joined(gs.map(g=>g.guest_name)),joined(gs.map(g=>g.organization||"—")),joined(gs.map(g=>g.position||"—")),
    joined(acts.map(x=>x.title)),joined(acts.map(x=>x.description||"—")),joined(acts.map(x=>assigneeByAction[x.id]||"تعیین نشده")),
    joined(acts.map(x=>x.due_at?dateTimeLabel(x.due_at):"بدون مهلت")),joined(acts.map(x=>priorityLabels[x.priority]||"نامشخص")),
    joined(acts.map(x=>actionStatusLabels[x.status]||"وضعیت نامشخص")),
    joined(acts.map(x=>{const progress=reports[x.id]?.progress_percent;return progress==null?"—":faNumber(progress)+"٪";})),
    joined(acts.map(x=>reports[x.id]?.report_text||"گزارشی ثبت نشده")),
    joined(acts.map(x=>reports[x.id]?reportStatusLabels[reports[x.id].review_status]||"وضعیت نامشخص":"—"))
   ];
  });
  return [{name:"گزارش جلسات",title:excelTitle,subtitle:excelSubtitle,headers,rows,widths}];
 }
 async function exportXlsx(){
  if(!previewOpen){setError("ابتدا پیش‌نمایش گزارش را مشاهده و بررسی کنید.");return;}
  setBusy(true);setError("");setMessage("");
  if(!await logExport("xlsx")){setBusy(false);return;}
  try{
   const blob=createWorkbookXlsx(sheets()),url=URL.createObjectURL(blob),a=document.createElement("a");
   a.href=url;a.download=`گزارش-جلسات-${new Date().toISOString().slice(0,10)}.xlsx`;
   document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1500);
   setMessage("فایل Excel تک‌برگه‌ای با همه مشخصات جلسات، مهمانان و اقدامات تهیه شد.");
  }catch{setError("ساخت فایل Excel با خطا مواجه شد.");}
  setBusy(false);
 }
 async function exportCsv(){
  if(!previewOpen){setError("ابتدا پیش‌نمایش گزارش را مشاهده و بررسی کنید.");return;}
  setBusy(true);setError("");setMessage("");
  if(!await logExport("csv")){setBusy(false);return;}
  const headers=["تاریخ جلسه","ساعت شروع","ساعت پایان","موضوع جلسه","مکان برگزاری","وضعیت جلسه","توضیحات","دلیل لغو","دلیل تعویق"];
  const quote=(v:unknown)=>{const s=String(v??"");const safe=/^\s*[=+@-]/.test(s)?"'"+s:s;return '"'+safe.replace(/"/g,'""')+'"';};
  const lines=filtered.map(m=>[dateLabel(m.meeting_date),shortTime(m.start_time),shortTime(m.end_time),m.subject,m.location||"",statusLabels[m.status]||"وضعیت نامشخص",m.description||"",m.cancellation_reason||"",m.postponement_reason||""].map(quote).join(","));
  const blob=new Blob(["\uFEFF",headers.map(quote).join(","),"\r\n",lines.join("\r\n")],{type:"text/csv;charset=utf-8"});
  const url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="گزارش-جلسات.csv";document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  setMessage("خروجی CSV تهیه و سابقه آن ثبت شد.");setBusy(false);
 }
 async function exportPdf(){
  if(!previewOpen){setError("ابتدا پیش‌نمایش گزارش را مشاهده و بررسی کنید.");return;}
  setBusy(true);setError("");setMessage("");
  if(!await logExport("pdf")){setBusy(false);return;}
  setBusy(false);window.print();
 }
 const dateRangeText=from||to?`از ${from?dateLabel(from):"ابتدای بازه"} تا ${to?dateLabel(to):"امروز"}`:"تمام بازه‌ها";
 const th="border border-[#1A3537]/20 bg-[#1A3537] px-2 py-2 text-right font-bold text-white";
 const td="border border-[#1A3537]/15 px-2 py-2 align-top";
 return <main dir="rtl" className="min-h-screen bg-[#F7F9F7] px-4 py-6 text-[#1A3637] sm:px-6 sm:py-8 lg:px-8">
  <div className="mx-auto max-w-7xl print:hidden">
   
   <header className="relative isolate overflow-hidden rounded-[26px] border border-[#E3EBE4] bg-white p-5 shadow-[0_8px_28px_rgba(26,54,55,0.045)] sm:p-7 lg:p-8">
    <div aria-hidden="true" className="pointer-events-none absolute -left-16 -top-20 -z-10 h-64 w-64 rounded-full bg-[#EAF3ED] blur-3xl"/>
    <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
     <div className="flex min-w-0 items-start gap-4">
      <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-[#EAF3ED] text-[#187A4F] sm:h-16 sm:w-16">
       <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-8 w-8" stroke="currentColor" strokeWidth="1.7"><path d="M7 3.5h7l5 5V20a1.5 1.5 0 0 1-1.5 1.5h-10A1.5 1.5 0 0 1 6 20V5a1.5 1.5 0 0 1 1-1.5Z"/><path d="M14 3.5V9h5M9 13h6m-6 3.5h6" strokeLinecap="round" strokeLinejoin="round"/></svg>
      </div>
      <div className="min-w-0">
       <p className="text-xs font-bold tracking-wide text-[#187A4F]">استخراج، بررسی و نگهداری داده‌ها</p>
       <div className="flex flex-wrap items-center gap-2">
        <h1 className="mt-1 text-2xl font-black tracking-tight text-[#1A3637] sm:text-3xl">گزارش‌گیری و خروجی اطلاعات</h1>
        <div className="relative">
         <button type="button" aria-label="راهنمای گزارش‌گیری" aria-expanded={helpOpen} onClick={()=>setHelpOpen(value=>!value)} className="mt-1 inline-flex h-8 w-8 items-center justify-center rounded-full border border-[#187A4F]/20 bg-[#F4F8F4] text-[#187A4F] transition hover:bg-[#EAF3ED] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F]">
          <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-[18px] w-[18px]" stroke="currentColor" strokeWidth="1.8"><circle cx="12" cy="12" r="9"/><path d="M9.7 9a2.35 2.35 0 1 1 3.9 1.75c-1.1.9-1.6 1.25-1.6 2.75M12 17h.01" strokeLinecap="round"/></svg>
         </button>
         {helpOpen && <div dir="rtl" className="absolute right-0 top-full z-30 mt-2 w-[min(420px,calc(100vw-48px))] rounded-2xl border border-[#DCE8DF] bg-white p-4 text-sm leading-7 text-[#52645D] shadow-[0_12px_35px_rgba(26,54,55,0.14)]">گزارش جامع جلسات، مهمانان، اقدامات و مصوبات، مسئولان پیگیری و آخرین وضعیت پیشرفت؛ دسترسی به این بخش و ثبت سوابق خروجی ویژه مدیرکل است.</div>}
        </div>
       </div>
      </div>
     </div>
     <span className="inline-flex shrink-0 items-center gap-2 self-start rounded-full border border-[#DCE8DF] bg-white px-3 py-2 text-xs font-bold text-[#66766B] sm:self-center">
      <span className={`h-2 w-2 rounded-full ${loading?"animate-pulse bg-amber-400":"bg-[#187A4F]"}`}/>
      {loading?"در حال دریافت اطلاعات":"اطلاعات گزارش آماده است"}
     </span>
    </div>
   </header>

   <section aria-label="خلاصه داده‌های گزارش" className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
    <article className="rounded-2xl border border-[#E3EBE4] bg-white p-4 shadow-[0_4px_18px_rgba(26,54,55,0.035)] sm:p-5">
     <div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold text-[#68756D]">جلسات در گزارش</span><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#187A4F]"><svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><rect x="3.5" y="5" width="17" height="16" rx="2.5"/><path d="M7.5 3v4M16.5 3v4M3.5 9.5h17" strokeLinecap="round"/></svg></span></div>
     <p className="mt-3 text-2xl font-black tabular-nums">{loading?"—":faNumber(filtered.length)}</p>
    </article>
    <article className="rounded-2xl border border-[#E3EBE4] bg-white p-4 shadow-[0_4px_18px_rgba(26,54,55,0.035)] sm:p-5">
     <div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold text-[#68756D]">مهمانان جلسات</span><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#FFF1EB] text-[#C45C3C]"><svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0m2-10h5m-2.5-2.5v5" strokeLinecap="round"/></svg></span></div>
     <p className="mt-3 text-2xl font-black tabular-nums">{loading?"—":faNumber(visibleGuests.length)}</p>
    </article>
    <article className="rounded-2xl border border-[#E3EBE4] bg-white p-4 shadow-[0_4px_18px_rgba(26,54,55,0.035)] sm:p-5">
     <div className="flex items-center justify-between gap-2"><span className="text-sm font-semibold text-[#68756D]">اقدامات و مصوبات</span><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#EEF2F0] text-[#52645D]"><svg viewBox="0 0 24 24" fill="none" className="h-5 w-5" stroke="currentColor" strokeWidth="1.8"><path d="M8 5h11a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2Z"/><path d="M3 9h3m-3 4h3m-3 4h3m5-7h6m-6 4h6" strokeLinecap="round"/></svg></span></div>
     <p className="mt-3 text-2xl font-black tabular-nums">{loading?"—":faNumber(visibleActions.length)}</p>
    </article>
   </section>

   <section aria-labelledby="report-filters-heading" className="mt-5 overflow-hidden rounded-[24px] border border-[#E3EBE4] bg-white shadow-[0_8px_28px_rgba(26,54,55,0.04)]">
    <div className="border-b border-[#E8EEE9] p-5 sm:p-6">
     <div className="flex flex-wrap items-center justify-between gap-3">
      <div><h2 id="report-filters-heading" className="text-lg font-black">تنظیم محدوده گزارش</h2><p className="mt-1 text-xs leading-6 text-[#78857C]">بازه زمانی و وضعیت جلسات موردنظر را انتخاب کنید.</p></div>
      <span className="rounded-full bg-[#EAF3ED] px-3 py-1.5 text-xs font-bold text-[#187A4F]">فیلترهای گزارش</span>
     </div>
    </div>
    <div className="space-y-5 p-4 sm:p-6">
     <div className="grid min-w-0 gap-4 md:grid-cols-2">
      <div className="min-w-0 rounded-2xl border border-[#E6EDE7] bg-[#FAFCFA] p-3 sm:p-4">
       <label className="mb-3 block text-sm font-bold text-[#344C3D]">بازه زمانی گزارش</label>
       <DateRangePicker value={dateRange} onChange={v=>{setDateRange(v);setPreviewOpen(false);}}/>
      </div>
      <div className="rounded-2xl border border-[#E6EDE7] bg-[#FAFCFA] p-4">
       <label htmlFor="report-status" className="flex items-center gap-2 text-sm font-bold text-[#344C3D]">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#EAF3ED] text-[#187A4F]"><svg viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.8"><path d="M4 6h16M7 12h10m-7 6h4" strokeLinecap="round"/></svg></span>
        وضعیت جلسه
       </label>
       <select id="report-status" value={status} onChange={e=>{setStatus(e.target.value);setPreviewOpen(false);}} className="mt-3 min-h-12 w-full rounded-xl border border-[#DCE5DE] bg-white px-3 py-3 text-sm font-normal text-[#1A3637] outline-none transition hover:border-[#B9CDBF] focus:border-[#187A4F] focus:ring-4 focus:ring-[#187A4F]/10">
        <option value="all">همه وضعیت‌ها</option>{Object.entries(statusLabels).map(([k,v])=><option key={k} value={k}>{v}</option>)}
       </select>
      </div>
     </div>
     <div className="flex flex-col gap-3 border-t border-[#E8EEE9] pt-5 sm:flex-row sm:items-center sm:justify-between">
      <div className="text-sm leading-7 text-[#68756D]"><span className="font-black text-[#1A3637]">{faNumber(filtered.length)}</span> جلسه <span className="mx-1 text-[#B0BBB3]">·</span> {faNumber(visibleGuests.length)} مهمان <span className="mx-1 text-[#B0BBB3]">·</span> {faNumber(visibleActions.length)} اقدام</div>
      <button type="button" disabled={busy||loading} onClick={()=>{setPreviewOpen(true);setError("");}} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#187A4F] px-5 py-3 text-sm font-bold text-white shadow-sm transition hover:-translate-y-0.5 hover:bg-[#126641] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50">
       <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" className="h-4 w-4" stroke="currentColor" strokeWidth="1.8"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></svg>
       مشاهده پیش‌نمایش گزارش
      </button>
     </div>
     <div className="rounded-2xl border border-[#E6EDE7] bg-[#FAFCFA] p-4 sm:p-5">
      <div className="mb-4"><h3 className="text-sm font-black text-[#1A3637]">دریافت خروجی گزارش</h3><p className="mt-1 text-xs leading-6 text-[#78857C]">پس از مشاهده پیش‌نمایش، قالب موردنظر را انتخاب کنید.</p></div>
      <div className="grid grid-cols-3 gap-3">
       <button type="button" aria-label="دریافت CSV" title="دریافت CSV" disabled={busy||loading||!previewOpen} onClick={()=>void exportCsv()} className="group flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-xl border border-[#E3EBE4] bg-white px-2 py-3 text-xs font-bold text-[#344C3D] transition hover:-translate-y-0.5 hover:border-[#E8604C]/40 hover:bg-[#FFF9F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] disabled:cursor-not-allowed disabled:opacity-35">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FFF1EB] transition group-hover:bg-[#FFE7DE]"><IconFileTypeCsv /></span><span>CSV</span>
       </button>
       <button type="button" aria-label="دریافت اکسل" title="دریافت اکسل" disabled={busy||loading||!previewOpen} onClick={()=>void exportXlsx()} className="group flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-xl border border-[#E3EBE4] bg-white px-2 py-3 text-xs font-bold text-[#344C3D] transition hover:-translate-y-0.5 hover:border-[#187A4F]/40 hover:bg-[#F3F8F4] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] disabled:cursor-not-allowed disabled:opacity-35">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EAF3ED] transition group-hover:bg-[#DCEEE1]"><IconFileTypeXls /></span><span>Excel</span>
       </button>
       <button type="button" aria-label="دریافت PDF" title="دریافت PDF" disabled={busy||loading||!previewOpen} onClick={()=>void exportPdf()} className="group flex min-h-[92px] flex-col items-center justify-center gap-2 rounded-xl border border-[#E3EBE4] bg-white px-2 py-3 text-xs font-bold text-[#344C3D] transition hover:-translate-y-0.5 hover:border-[#E8604C]/40 hover:bg-[#FFF9F6] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#187A4F] disabled:cursor-not-allowed disabled:opacity-35">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#FFF1EB] transition group-hover:bg-[#FFE7DE]"><IconFileTypePdf /></span><span>PDF</span>
       </button>
      </div>
      {!previewOpen&&<p className="mt-3 text-center text-[11px] leading-5 text-[#849087]">سه قالب خروجی پس از آماده‌سازی پیش‌نمایش فعال می‌شوند.</p>}
     </div>
    </div>
   </section>

   <section aria-labelledby="report-preview-heading" className="mt-7">
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
     <div><h2 id="report-preview-heading" className="text-xl font-black text-[#1A3637]">پیش‌نمایش گزارش جلسات</h2><p className="mt-1 text-xs leading-6 text-[#78857C]">نمایش خلاصه اطلاعات پیش از دریافت فایل خروجی</p></div>
     {previewOpen&&<span className="rounded-full border border-[#DCE8DF] bg-white px-3 py-1.5 text-xs font-bold text-[#187A4F]">پیش‌نمایش فعال</span>}
    </div>
    {!previewOpen?<div className="rounded-2xl border border-dashed border-[#BFCFC3] bg-white px-5 py-14 text-center"><span className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#EAF3ED] text-[#187A4F]"><svg viewBox="0 0 24 24" fill="none" className="h-6 w-6" stroke="currentColor" strokeWidth="1.8"><path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/></svg></span><p className="mt-3 text-sm font-bold text-[#52645D]">هنوز پیش‌نمایشی تهیه نشده است</p><p className="mt-1 text-xs text-[#849087]">فیلترها را تعیین و گزینه مشاهده پیش‌نمایش را انتخاب کنید.</p></div>
    :loading?<div className="rounded-2xl border border-[#E3EBE4] bg-white py-14 text-center"><span className="mx-auto block h-8 w-8 animate-spin rounded-full border-2 border-[#187A4F]/20 border-t-[#187A4F]"/><p className="mt-3 text-sm text-[#68756D]">در حال بارگذاری اطلاعات…</p></div>
    :filtered.length===0?<div className="rounded-2xl border border-dashed border-[#BFCFC3] bg-white p-10 text-center text-sm text-[#68756D]">جلسه‌ای با این فیلترها یافت نشد.</div>
    :<div className="overflow-hidden rounded-2xl border border-[#E3EBE4] bg-white shadow-sm"><div className="overflow-x-auto"><table className="w-full min-w-[950px] text-right text-xs"><thead className="bg-[#EAF3ED] text-[#1A3637]"><tr>{["تاریخ","شروع","پایان","موضوع","مکان برگزاری","وضعیت","تعداد مهمان","تعداد اقدام","توضیحات"].map(x=><th key={x} className="whitespace-nowrap px-3 py-3 font-black">{x}</th>)}</tr></thead><tbody>{filtered.map(m=><tr key={m.id} className="border-t border-[#E8EEE9] transition hover:bg-[#FAFCFA]"><td className="whitespace-nowrap px-3 py-3">{dateLabel(m.meeting_date)}</td><td className="px-3 py-3" dir="ltr">{shortTime(m.start_time)}</td><td className="px-3 py-3" dir="ltr">{shortTime(m.end_time)}</td><td className="max-w-[220px] px-3 py-3 font-bold">{m.subject}</td><td className="px-3 py-3">{m.location||"—"}</td><td className="px-3 py-3"><span className="inline-flex rounded-full bg-[#F1F5F2] px-2 py-1 text-[11px] font-semibold">{statusLabels[m.status]||"وضعیت نامشخص"}</span></td><td className="px-3 py-3">{faNumber(guests.filter(g=>g.meeting_id===m.id).length)}</td><td className="px-3 py-3">{faNumber(actions.filter(a=>a.meeting_id===m.id).length)}</td><td className="max-w-[260px] px-3 py-3">{m.description||"—"}</td></tr>)}</tbody></table></div><div className="border-t border-[#E8EEE9] bg-[#FAFCFA] px-4 py-3 text-xs text-[#68756D]">نمایش {faNumber(filtered.length)} جلسه بر اساس فیلترهای انتخاب‌شده</div></div>}
   </section>
  </div>
  <section className="print-report hidden">
   <header className="mb-5 border-b-4 border-[#17794F] pb-4 text-center">
    <p className="text-sm font-bold text-[#17794F]">سامانه سامان‌دهی و مدیریت جلسات</p>
    <h1 className="mt-2 text-3xl font-black text-[#1A3537]">گزارش جامع برنامه جلسات</h1>
    <p className="mt-2 text-sm text-[#68756D]">{dateRangeText} | فیلتر وضعیت: {status==="all"?"همه وضعیت‌ها":statusLabels[status]||"وضعیت نامشخص"}</p>
    <p className="mt-1 text-xs text-[#68756D]">تعداد جلسات: {faNumber(filtered.length)} | مهمانان: {faNumber(visibleGuests.length)} | اقدامات و مصوبات: {faNumber(visibleActions.length)}</p>
   </header>
   <table className="w-full border-collapse text-[8.5pt]">
    <thead><tr>{["تاریخ","زمان جلسه","موضوع و وضعیت","مکان برگزاری","توضیحات و دلایل","مهمانان","اقدامات و مصوبات","مسئولان و مهلت‌ها","پیشرفت و گزارش آخر"].map(x=><th className={th} key={x}>{x}</th>)}</tr></thead>
    <tbody>{filtered.map(m=>{
     const meetingGuests=visibleGuests.filter(g=>g.meeting_id===m.id);
     const meetingActions=visibleActions.filter(a=>a.meeting_id===m.id);
     const notes=[m.description&&"شرح: "+m.description,m.cancellation_reason&&"دلیل لغو: "+m.cancellation_reason,m.postponement_reason&&"دلیل تعویق: "+m.postponement_reason].filter(Boolean);
     return <tr key={m.id}>
      <td className={td}>{dateLabel(m.meeting_date)}</td>
      <td className={td}><span dir="ltr">{shortTime(m.start_time)} تا {shortTime(m.end_time)}</span></td>
      <td className={td}><strong>{m.subject}</strong><br/>{statusLabels[m.status]||"وضعیت نامشخص"}</td>
      <td className={td}>{m.location||"—"}</td>
       <td className={td}>{notes.length?notes.join(" | "):"—"}</td>
      <td className={td}>{meetingGuests.length?meetingGuests.map(g=>[g.guest_name,g.organization,g.position].filter(Boolean).join(" ـ ")).join("؛ "):"مهمانی ثبت نشده است"}</td>
      <td className={td}>{meetingActions.length?meetingActions.map(a=>a.title+" ("+(actionStatusLabels[a.status]||"وضعیت نامشخص")+")").join("؛ "):"اقدامی ثبت نشده است"}</td>
      <td className={td}>{meetingActions.length?meetingActions.map(a=>(assigneeByAction[a.id]||"تعیین نشده")+"؛ مهلت: "+(a.due_at?dateTimeLabel(a.due_at):"بدون مهلت")).join(" | "):"—"}</td>
      <td className={td}>{meetingActions.length?meetingActions.map(a=>{const r=reports[a.id];return a.title+": "+(r?.progress_percent==null?"پیشرفتی ثبت نشده":faNumber(r.progress_percent)+"٪")+(r?.report_text?"؛ "+r.report_text:"");}).join(" | "):"—"}</td>
     </tr>;
    })}</tbody>
   </table>
   <footer className="mt-5 border-t border-[#1A3537]/20 pt-2 text-center text-[8pt] text-[#68756D]">این گزارش از سامانه سامان‌دهی و مدیریت جلسات استخراج شده است.</footer>
  </section>
 </main>;
}
