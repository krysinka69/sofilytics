import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import type { ReactNode } from "react";
import { APP } from "@/lib/brand";
import "./globals.css";

export const metadata: Metadata = { title: { default: APP, template: `%s · ${APP}` }, description: "Personal bet tracking and analytics", robots: { index: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function Root({ children }: { children: ReactNode }) {
  const theme = (await cookies()).get("tracker_theme")?.value === "light" ? "light" : "dark";
  return <html lang="en" data-theme={theme}><body>{children}</body></html>;
}
