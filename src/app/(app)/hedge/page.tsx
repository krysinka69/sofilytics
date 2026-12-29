import type { Metadata } from "next";
import { HedgePage } from "@/components/hedge-page";
export const metadata: Metadata = { title: "Hedge" };
export default function Page() { return <HedgePage />; }
