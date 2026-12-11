"use client";
import Link from "next/link";
import {useEffect,useState} from "react";
import {useRouter} from "next/navigation";
import {createClient} from "@/lib/supabase/client";
type Profile={username:string;full_name:string};
const labels:Record<string,string>={director_general:"مدیرکل",responsible_expert:"کارشناس مسئول",followup_expert:"کارشناس پیگیری"};
export default function DashboardPage(){
 const router=useRouter();const [profile,setProfile]=useState<Profile|null>(null);const [role,setRole]=useState("نامشخص");const [message,setMessage]=useState("");const [loading,setLoading]=useState(true);
 useEffect(()=>{let alive=true;const supabase=createClient();(async()=>{const {data:{user}}=await supabase.auth.getUser();if(!user){router.replace("/login");return;}
 const [{data:p,error:pe},{data:roles,error:re}]=await Promise.all([supabase.from("profiles").select("username,full_name").eq("id",user.id).maybeSingle(),supabase.from("user_roles").select("role").eq("user_id",user.id).eq("is_active",true)]);
 if(!alive)return;if(pe||re)setMessage("دریافت اطلاعات حساب با مشکل روبه‌رو شد؛ دسترسی پایگاه داده را بررسی کنید.");if(p)setProfile(p);const activeRole=roles?.[0]?.role;if(activeRole)setRole(labels[activeRole]||activeRole);else setMessage("حساب شما هنوز نقش فعال ندارد یا درخواست ثبت‌نام در انتظار بررسی مدیرکل است.");setLoading(false);})();return()=>{alive=false}},[router]);
 async function logout(){await createClient().auth.signOut();router.replace("/");router.refresh()}
 if(loading)return <main className="flex min-h-screen items-center justify-center">در حال دریافت اطلاعات حساب…</main>;
 return <main className="min-h-screen px-5 py-8 sm:px-8"><header className="mx-auto flex max-w-6xl justify-between"><Link href="/" className="font-black">سامانه مدیریت جلسات</Link><button onClick={logout} className="rounded-xl border px-4 py-2 text-sm font-bold">خروج</button></header><section className="mx-auto mt-12 max-w-6xl rounded-3xl bg-[#1A3537] p-8 text-[#FFFAF0] sm:p-12"><p className="text-sm text-white/65">پنل کاربری</p><h1 className="mt-3 text-3xl font-black">{profile?.full_name||"کاربر سامانه"}</h1><p className="mt-3 text-sm text-white/75">نام کاربری: <b dir="ltr">{profile?.username}</b> · نقش: {role}</p></section>{message&&<div role="status" className="mx-auto mt-6 max-w-6xl rounded-2xl bg-[#F36241]/10 p-5 text-sm leading-8">{message}</div>}<section className="mx-auto mt-8 grid max-w-6xl gap-5 md:grid-cols-2 lg:grid-cols-3">
 {[{title:"ثبت درخواست جلسه",desc:"ثبت موضوع، تاریخ، ساعت و مهمانان جلسه",href:"/dashboard/meetings",action:"ثبت جلسه"},{title:"اعلان‌های من",desc:"مشاهده پیام‌ها و تغییرات مرتبط با حساب شما",href:"/dashboard/notifications",action:"مشاهده اعلان‌ها"},...(roleKey==="director_general"?[{title:"مدیریت کاربران",desc:"بررسی درخواست‌های عضویت و تعیین نقش کاربران",href:"/dashboard/director",action:"مدیریت درخواست‌ها"}]:[])].map(x=><article key={x.title} className="rounded-2xl border border-[#1A3537]/10 bg-white p-6"><h2 className="font-black">{x.title}</h2><p className="mt-3 text-sm leading-7 text-[#818169]">{x.desc}</p><Link href={x.href} className="mt-5 inline-flex rounded-xl bg-[#17794F] px-4 py-2.5 text-xs font-bold text-white">{x.action}</Link></article>)}
 <article className="rounded-2xl border border-[#1A3537]/10 bg-white p-6"><h2 className="font-black">اقدامات و مصوبات</h2><p className="mt-3 text-sm leading-7 text-[#818169]">پیگیری مسئولیت‌ها، مهلت‌ها و گزارش پیشرفت.</p><span className="mt-5 inline-flex text-xs text-[#818169]">در مرحله توسعه</span></article>
 </section></main>
}