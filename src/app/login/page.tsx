import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { currentUser, hasUsers } from "@/lib/server/auth";
import { LoginForm } from "@/components/login-form";

export const metadata: Metadata = { title: "Sign in" };
export default async function Login() {
  if (await currentUser()) redirect("/");
  return <main><LoginForm firstRun={!hasUsers()} /></main>;
}
