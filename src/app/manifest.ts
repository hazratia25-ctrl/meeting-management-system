import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "سامانه سامان‌دهی و مدیریت جلسات",
    short_name: "مدیریت جلسات",
    description: "سامانه یکپارچه ثبت، برنامه‌ریزی و پیگیری جلسات و مصوبات",
    lang: "fa",
    dir: "rtl",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#FFFFFF",
    theme_color: "#187A4F",
    icons: [
      {
        src: "/install-icon.svg?v=20261225-2",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
