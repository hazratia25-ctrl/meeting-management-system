import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "سامانه سامان‌دهی و مدیریت جلسات",
  description: "سامانه یکپارچه ثبت، برنامه‌ریزی و پیگیری جلسات و مصوبات",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
