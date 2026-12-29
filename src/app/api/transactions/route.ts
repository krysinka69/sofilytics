import { z } from "zod";
import { handler } from "@/lib/server/api";
import { UserError } from "@/lib/server/auth";
import { get, run, transaction } from "@/lib/server/db";
import { assertOwned, newTransferGroup } from "@/lib/server/bets";
import { toMinor } from "@/lib/engine/money";
import { COSTS, parseMoney, type CostLabel } from "@/lib/import/cash";

const amount = z.string().transform((v, ctx) => { const d = parseMoney(v); if (!d || d.isZero() || d.abs().gt(1e10)) { ctx.addIssue({ code: "custom", message: "Enter an amount" }); return z.NEVER; } return toMinor(d); });
const base = { bankrollId: z.number().int(), amount, at: z.number().int().min(0), note: z.string().trim().max(500).optional() };
const schema = z.discriminatedUnion("kind", [
  z.object({ kind: z.enum(["deposit", "withdrawal", "adjustment"]), bookmakerId: z.number().int().nullish(), ...base }),
  z.object({ kind: z.literal("cost"), label: z.enum(Object.keys(COSTS) as [CostLabel, ...CostLabel[]]), bookmakerId: z.number().int().nullish(), ...base }),
  z.object({ kind: z.literal("transfer"), toBankrollId: z.number().int(), received: amount.optional(), ...base }),
]);
export const POST = handler(async ({ user, req }) => {
  const b = schema.parse(await req.json());
  assertOwned(user.id, "bankrolls", b.bankrollId);
  if (b.kind !== "adjustment" && b.amount < 0) throw new UserError("Enter a positive amount.");
  const add = (roll: number, value: number, bookmaker: number | null, group: string | null, label: CostLabel | null = null) =>
    run("INSERT INTO transactions (user_id, bankroll_id, bookmaker_id, kind, amount, at, note, transfer_group, label, outside) VALUES (?,?,?,?,?,?,?,?,?,?)", user.id, roll, bookmaker, b.kind, value, b.at, b.note || null, group, label, +(!!label && !bookmaker));
  transaction(() => {
    if (b.kind === "transfer") {
      if (b.toBankrollId === b.bankrollId) throw new UserError("Choose two different bankrolls.");
      assertOwned(user.id, "bankrolls", b.toBankrollId);
      const cur = (id: number) => get<{ currency: string }>("SELECT currency FROM bankrolls WHERE id = ?", id)!.currency;
      const same = cur(b.bankrollId) === cur(b.toBankrollId);
      if (!same && (!b.received || b.received < 0)) throw new UserError("These bankrolls use different currencies. Enter the amount that arrived.");
      const group = newTransferGroup();
      add(b.bankrollId, -b.amount, null, group); add(b.toBankrollId, same ? b.amount : b.received!, null, group);
    } else {
      if (b.bookmakerId) assertOwned(user.id, "bookmakers", b.bookmakerId);
      add(b.bankrollId, b.kind === "withdrawal" || b.kind === "cost" ? -b.amount : b.amount, b.bookmakerId ?? null, null, b.kind === "cost" ? b.label : null); // a cost paid from a bookmaker account lowers the balance, any other doesn't
    }
  });
});
export const DELETE = handler(({ user, query }) => {
  const row = get<{ id: number; transfer_group: string | null }>("SELECT id, transfer_group FROM transactions WHERE id = ? AND user_id = ?", Number(query.get("id")), user.id);
  if (!row) throw new UserError("That entry no longer exists.", 404);
  if (row.transfer_group) run("DELETE FROM transactions WHERE transfer_group = ? AND user_id = ?", row.transfer_group, user.id);
  else run("DELETE FROM transactions WHERE id = ?", row.id);
});
