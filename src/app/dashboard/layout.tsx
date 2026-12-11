import type { ReactNode } from "react";
import DashboardShell from "./dashboard-shell";

// Every dashboard page depends on the authenticated user's session and
// Supabase data. Render these routes per request, never during static export.
export const dynamic = "force-dynamic";
export const revalidate = 0;

export default function DashboardLayout({ children }: { children: ReactNode }) {
  return <DashboardShell>{children}</DashboardShell>;
}
