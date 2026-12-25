import type { Metadata, Viewport } from "next";
import { Vazirmatn } from "next/font/google";
import Script from "next/script";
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
  applicationName: "سامانه سامان‌دهی و مدیریت جلسات",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/icon.svg?v=20261225-3", type: "image/svg+xml" }],
    shortcut: ["/icon.svg?v=20261225-3"],
  },
  appleWebApp: {
    capable: true,
    title: "مدیریت جلسات",
    statusBarStyle: "default",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#187A4F",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fa" dir="rtl" suppressHydrationWarning className={vazirmatn.variable}>
      <head>
        <Script id="kara-theme-init" strategy="beforeInteractive">
          {`try { if (localStorage.getItem("kara-theme") === "dark") document.documentElement.dataset.theme = "dark"; } catch (_) {}`}
        </Script>
        <Script id="pwa-service-worker" strategy="afterInteractive">
          {`if ("serviceWorker" in navigator) { window.addEventListener("load", () => { navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).then((registration) => registration.update().catch(() => {})).catch(() => {}); }); }`}
        </Script>
      </head>
      <body><SystemAlertProvider>{children}</SystemAlertProvider></body>
    </html>
  );
}
