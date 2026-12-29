import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { currentUser } from "@/lib/server/auth";
import { syncLacks } from "@/lib/server/sync";
import { Shell } from "@/components/shell";

export default async function AppLayout({ children }: { children: ReactNode }) {
  if (!(await currentUser())) redirect("/login");
  return <Suspense><Shell canSync={syncLacks() !== "files"}>{children}</Shell></Suspense>;
}
