"use client";
import useSWR, { useSWRConfig } from "swr";
import { useCallback } from "react";
import { request } from "@/lib/request";
import type { Settings } from "@/lib/settings";

export class ApiError extends Error { constructor(message: string, readonly status: number, readonly fields: Record<string, string> = {}) { super(message); } }
export async function api<T = unknown>(url: string, method: "GET" | "POST" | "PUT" | "DELETE" = "GET", body?: unknown): Promise<T> {
  let r: Response;
  try { r = await request(url, { method, headers: body === undefined ? undefined : { "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new ApiError("The tracker isn't responding. Check that it is still running.", 0); }
  if (r.status === 401 && location.pathname !== "/login") location.assign("/login");
  const data = await r.json().catch(() => ({ error: "Unexpected answer from the server." }));
  if (!r.ok) throw new ApiError(data.error ?? "Request failed.", r.status, data.fields);
  return data as T;
}
export async function download(url: string, body?: unknown) {
  const r = await request(url, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw new ApiError((await r.json().catch(() => ({}))).error ?? "Download failed.", r.status);
  const link = document.createElement("a"), href = URL.createObjectURL(await r.blob());
  link.href = href; link.download = /filename="([^"]+)"/.exec(r.headers.get("content-disposition") ?? "")?.[1] ?? "download";
  link.click(); setTimeout(() => URL.revokeObjectURL(href), 10_000);
}
export const useApi = <T,>(url: string | null, refreshInterval = 0) => useSWR<T, ApiError>(url, (u: string) => api<T>(u), { keepPreviousData: true, refreshInterval });
/** Any change to bets or money can change every number, so everything on screen is read again. */
export function useRefresh() {
  const { mutate } = useSWRConfig();
  return useCallback(() => mutate(() => true), [mutate]);
}
/** A market or league that was bet on. `alone` is 0 when it only occurs next to others in an accumulator. */
export interface Named { sport: string | null; country: string | null; name: string; alone: number }
export interface Options {
  settings: Settings; email: string; isOwner: boolean; betCount: number; demo: boolean;
  /** some bet has closing odds or a probability, so figures such as CLV exist */
  priced: boolean;
  bankrolls: { id: number; name: string; currency: string; archived: boolean; isDemo: boolean }[]; bookmakers: { id: number; name: string }[];
  sport: string[]; competition: string[]; country: string[]; market: string[]; tipster: string[]; category: string[]; tags: string[];
  markets: Named[]; leagues: Named[];
  presets: { id: number; name: string; query: string }[];
}
export const useOptions = () => useApi<Options>("/api/options").data;
