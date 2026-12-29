import type { Metadata } from "next";
import { BankrollsPage } from "@/components/bankrolls-page";
export const metadata: Metadata = { title: "Bankrolls" };
export default function Page() { return <BankrollsPage />; }
