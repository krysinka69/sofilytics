"use client";
import { useMemo, useState } from "react";
import { APP } from "@/lib/brand";
import { api } from "./api";
import { Mark } from "./logo";
import { Title } from "./motion";
import { Trail } from "./trail";
import { Button, Field, Input } from "./ui";

export function LoginForm({ firstRun }: { firstRun: boolean }) {
  const [create, setCreate] = useState(firstRun), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  // Only a shape to look at: there is no data to show before signing in.
  const shape = useMemo(() => Array.from({ length: 90 }, (_, i) => 6 * Math.sin(i / 9) + i * 0.32 + 2.5 * Math.sin(i / 3.1)), []);
  return <section data-theme="dark" className="relative isolate grid min-h-dvh items-center overflow-hidden bg-[linear-gradient(180deg,#303030,#0b0b0b_64%)]">
    <Trail values={shape} className="-z-10 opacity-80" />
    <form data-headline className="gutter w-full max-w-xl py-6" onSubmit={async (e) => {
      e.preventDefault(); setBusy(true); setError("");
      const d = new FormData(e.currentTarget);
      try { await api("/api/auth", "POST", { action: create ? "signup" : "signin", email: d.get("email"), password: d.get("password") }); location.assign("/"); }
      catch (x) { setError((x as Error).message); setBusy(false); }
    }}>
      <Mark className="mb-7 h-[clamp(52px,6vw,76px)] w-auto" />
      <Title as="h1" text={APP} className="text-[clamp(44px,7vw,92px)] leading-[0.94]" />
      <p className="mt-6 mb-8 max-w-sm text-base text-dim">{create ? "Create your account. It stays on this computer, and nothing is sent anywhere." : "Sign in to see your bets. They are stored on this computer."}</p>
      <div className="max-w-sm space-y-4">
        <Field label="Email"><Input name="email" type="email" required autoComplete="username" autoFocus className="!bg-black/50" /></Field>
        <Field label="Password" hint={create ? "At least 8 characters. It can't be reset, so store it safely." : undefined}><Input name="password" type="password" required minLength={create ? 8 : 1} autoComplete={create ? "new-password" : "current-password"} className="!bg-black/50" /></Field>
        {error && <p role="alert" className="text-sm text-neg">{error}</p>}
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pt-3"><Button type="submit" variant="primary" busy={busy} className="!h-12 !px-9">{create ? "Create account" : "Sign in"}</Button>
          <button type="button" onClick={() => { setCreate(!create); setError(""); }} className="text-sm link">{create ? "I already have an account" : "Create an account"}</button></div>
      </div>
    </form></section>;
}
