import type { Metadata } from "next";
import { BookmakersPage } from "@/components/bookmakers-page";
export const metadata: Metadata = { title: "Bookmakers" };
export default function Page() { return <BookmakersPage />; }
