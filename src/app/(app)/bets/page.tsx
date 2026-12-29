import type { Metadata } from "next";
import { BetsPage } from "@/components/bets-page";
export const metadata: Metadata = { title: "Bets" };
export default function Page() { return <BetsPage />; }
