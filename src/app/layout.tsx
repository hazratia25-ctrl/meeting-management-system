import type { Metadata } from "next";
import { Vazirmatn } from "next/font/google";
import "./globals.css";
import { SystemAlertProvider } from "@/components/system-alerts";

const vazirmatn = Vazirmatn({
  subsets: ["arabic"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-vazirmatn",
});

export const metadata: Metadata = {
  title: "سامانه سامان‌دهی و مدیریت جلسات",
  description: "سامانه یکپارچه ثبت، برنامه‌ریزی و پیگیری جلسات و مصوبات",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl" className={vazirmatn.variable}>
      <body><SystemAlertProvider>{children}</SystemAlertProvider></body>
    </html>
  );
}
