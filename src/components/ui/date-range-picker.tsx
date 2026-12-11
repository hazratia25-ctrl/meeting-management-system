"use client";
import {useMemo,useState} from "react";
import {fa} from "@/lib/utils";
import {JALALI_MONTHS,JALALI_WEEKDAYS_SHORT,formatJalali,jalaliMonthLength,jalaliWeekday,toGregorian,toJalali} from "@/lib/jalali";
export type DateRange={from:Date|null;to:Date|null};
const day=(d:Date)=>new Date(d.getFullYear(),d.getMonth(),d.getDate());
const ordered=(a:Date,b:Date):[Date,Date]=>a<=b?[a,b]:[b,a];
const ago=(n:number)=>{const d=day(new Date());d.setDate(d.getDate()-n);return d;};
export function formatJalaliRange(r:DateRange){if(!r.from)return"";if(!r.to)return"از "+formatJalali(r.from);const[a,b]=ordered(r.from,r.to),x=toJalali(a),y=toJalali(b);return x.jy===y.jy&&x.jm===y.jm?fa(x.jd)+" تا "+fa(y.jd)+" "+JALALI_MONTHS[y.jm-1]+" "+fa(y.jy):formatJalali(a)+" تا "+formatJalali(b);}
export function DateRangePicker({value,onChange}:{value:DateRange;onChange:(r:DateRange)=>void}){
 const[open,setOpen]=useState(false);const[hover,setHover]=useState<Date|null>(null);const now=day(new Date());const initial=toJalali(value.from||now);const[view,setView]=useState(initial);
 const months=useMemo(()=>[0,1].map(i=>{let m=view.jm+i,y=view.jy;if(m>12){m-=12;y++;}return{jm:m,jy:y};}),[view]);
 const pick=(d:Date)=>{if(!value.from||value.to)onChange({from:d,to:null});else onChange({from:ordered(value.from,d)[0],to:ordered(value.from,d)[1]});};
 const preset=(n:number)=>{onChange({from:ago(n-1),to:now});setOpen(false);};
 const clear=()=>onChange({from:null,to:null});
 const label=formatJalaliRange(value);
 return <div className="relative" dir="rtl">
  <div className="flex min-h-11 items-center gap-2 rounded-xl border border-[#1A3537]/15 bg-white px-3">
   <button type="button" onClick={()=>setOpen(!open)} aria-expanded={open} className="min-h-10 flex-1 text-right text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#17794F]">{label||"انتخاب بازه تاریخ شمسی"} <span className="me-2 text-[#17794F]">▦</span></button>
   {value.from&&<button type="button" onClick={clear} aria-label="پاک کردن بازه" className="rounded-lg px-2 py-1 text-[#68756D] hover:bg-[#F3F5F1]">×</button>}
  </div>
  {open&&<div className="absolute start-0 top-full z-50 mt-2 w-[min(94vw,570px)] rounded-2xl border border-[#1A3537]/15 bg-white p-4 shadow-xl">
   <div className="mb-3 flex flex-wrap gap-2">{[{label:"امروز",n:1},{label:"۷ روز گذشته",n:7},{label:"۳۰ روز گذشته",n:30}].map(p=><button key={p.label} type="button" onClick={()=>preset(p.n)} className="rounded-full border border-[#1A3537]/15 px-3 py-1.5 text-xs hover:bg-[#F3F5F1]">{p.label}</button>)}<button type="button" onClick={()=>{const x=toJalali(now);onChange({from:toGregorian(x.jy,x.jm,1),to:now});setOpen(false);}} className="rounded-full border border-[#1A3537]/15 px-3 py-1.5 text-xs hover:bg-[#F3F5F1]">این ماه</button></div>
   <div className="mb-3 flex items-center justify-between"><button type="button" onClick={()=>setView(v=>v.jm===1?{jy:v.jy-1,jm:12}:{...v,jm:v.jm-1})} className="rounded-lg px-3 py-2 hover:bg-[#F3F5F1]" aria-label="ماه قبل">›</button><span className="text-xs text-[#68756D]">ابتدا و انتهای بازه را انتخاب کنید</span><button type="button" onClick={()=>setView(v=>v.jm===12?{jy:v.jy+1,jm:1}:{...v,jm:v.jm+1})} className="rounded-lg px-3 py-2 hover:bg-[#F3F5F1]" aria-label="ماه بعد">‹</button></div>
   <div className="grid gap-4 sm:grid-cols-2">{months.map(m=>{const first=toGregorian(m.jy,m.jm,1),offset=jalaliWeekday(first),count=jalaliMonthLength(m.jy,m.jm);return <div key={m.jy+"-"+m.jm}><p className="mb-2 text-center text-sm font-bold">{JALALI_MONTHS[m.jm-1]} {fa(m.jy)}</p><div className="grid grid-cols-7 gap-y-1 text-center text-[11px]">{JALALI_WEEKDAYS_SHORT.map((w,i)=><span key={w} className={i===6?"py-1 text-[#F36241]":"py-1 text-[#68756D]"}>{w}</span>)}{Array.from({length:offset+count},(_,i)=>i<offset?null:i-offset+1).map((d,i)=>{if(!d)return <span key={"x"+i}/>;const date=toGregorian(m.jy,m.jm,d);const start=!!value.from&&date.toDateString()===value.from.toDateString(),end=!!value.to&&date.toDateString()===value.to.toDateString(),between=!!value.from&&!!value.to&&date>value.from&&date<value.to,preview=!!value.from&&!value.to&&!!hover&&date>=ordered(value.from,hover)[0]&&date<=ordered(value.from,hover)[1];return <button key={d} type="button" onClick={()=>{pick(date);if(value.from&&!value.to)setOpen(false);}} onMouseEnter={()=>setHover(date)} className={`h-8 rounded-md text-xs ${start||end?"bg-[#17794F] text-white":between||preview?"bg-[#E8F0E9] text-[#1A3537]":i%7===6?"text-[#F36241] hover:bg-[#F3F5F1]":"hover:bg-[#F3F5F1]"}`}>{fa(d)}</button>})}</div></div>})}</div>
   <div className="mt-4 flex items-center justify-between border-t border-[#1A3537]/10 pt-3"><span className="text-xs text-[#68756D]">{label||"بازه‌ای انتخاب نشده"}</span><button type="button" onClick={()=>setOpen(false)} className="rounded-lg bg-[#1A3537] px-4 py-2 text-xs font-bold text-white">تأیید بازه</button></div>
  </div>}
 </div>;
}
