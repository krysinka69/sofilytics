import { z } from "zod";
import { handler } from "@/lib/server/api";
import { UserError } from "@/lib/server/auth";
import { assertOwned } from "@/lib/server/bets";
import { importCash, undoCash } from "@/lib/server/cash";
import { parseMoney } from "@/lib/import/cash";

const schema = z.object({
  action: z.enum(["preview", "commit"]), text: z.string().trim().min(1, "The file is empty").max(10_000_000, "The file is larger than 10 MB"), bankrollId: z.number().int(),
  payees: z.record(z.string(), z.string().max(40)).default({}), replace: z.array(z.number().int()).nullable().default(null), inAccounts: z.string().default(""),
});
export const POST = handler(async ({ user, req }) => {
  const b = schema.parse(await req.json()), inAccounts = b.inAccounts.trim() ? parseMoney(b.inAccounts) : null;
  if (b.inAccounts.trim() && (!inAccounts || inAccounts.isNegative())) throw new UserError("What is in your accounts must be a number.");
  assertOwned(user.id, "bankrolls", b.bankrollId);
  return importCash(user, b.text, { bankrollId: b.bankrollId, payees: b.payees, replace: b.replace, inAccounts }, b.action === "commit");
});
export const DELETE = handler(({ user, query }) => undoCash(user, query.get("batch") ?? ""));
