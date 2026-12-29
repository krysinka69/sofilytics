import { handler } from "@/lib/server/api";
import { UserError } from "@/lib/server/auth";
import { get, run } from "@/lib/server/db";
import { accountsOf, accountTotals, balanceSeries, bankrollsOf, bankrollSummary, cashByBook, converter, costsByLabel } from "@/lib/server/analytics";
import { bankrollBody } from "@/lib/server/bankroll-schema";

export const GET = handler(({ user, query }) => {
  const ids = query.getAll("bankroll").map(Number).filter(Number.isInteger);
  const convert = converter(user), rows = bankrollsOf(user.id).map(bankrollSummary);
  const chosen = rows.filter((r) => (ids.length ? ids.includes(r.id) : !r.archived));
  const sum = (key: "balance" | "available" | "profit" | "turnover" | "deposits" | "withdrawals" | "initial_balance" | "open" | "transfers" | "adjustments" | "costs" | "spent" | "untracked" | "mismatch") => chosen.reduce((s, r) => s + (convert(r[key], r.currency) ?? 0), 0);
  const total = { balance: sum("balance"), available: sum("available"), profit: sum("profit"), turnover: sum("turnover"), deposits: sum("deposits"), withdrawals: sum("withdrawals"), initial: sum("initial_balance"), open: sum("open"),
    moved: sum("transfers") + sum("adjustments"), costs: sum("costs"), spent: sum("spent"), untracked: sum("untracked"), mismatch: sum("mismatch") };
  const shown = chosen.map((r) => r.id);
  return { currency: user.settings.currency, bankrolls: rows.map((r) => ({ ...r, accounts: accountsOf(r.id) })), accounts: accountTotals(user, chosen), books: cashByBook(user, shown), costs: costsByLabel(user, shown), total: { ...total, yield: total.turnover ? (total.profit / total.turnover) * 100 : null }, ...balanceSeries(user, ids.length ? ids : undefined) };
});
export const POST = handler(async ({ user, req }) => {
  const b = bankrollBody.parse(await req.json());
  if (get("SELECT 1 FROM bankrolls WHERE user_id = ? AND name = ?", user.id, b.name)) throw new UserError("You already have a bankroll with that name.");
  return { id: Number(run("INSERT INTO bankrolls (user_id, name, currency, initial_balance, opened_at) VALUES (?,?,?,?,?)", user.id, b.name, b.currency, b.initialBalance, Date.now()).lastInsertRowid) };
});
