import { beforeEach, describe, expect, it } from "vitest";
import { all, get, run } from "@/lib/server/db";
import { betSchema, saveBet } from "@/lib/server/bets";
import { accountsOf, accountTotals, balanceSeries, bankrollsOf, bankrollSummary, cashByBook, costsByLabel, loadBets } from "@/lib/server/analytics";
import { checkBalance, importCash, setAccounts, undoCash, type CashOptions } from "@/lib/server/cash";
import { guessPayee, parseMoney } from "@/lib/import/cash";
import { computeMetrics } from "@/lib/engine/metrics";
import { Decimal } from "@/lib/engine/money";
import { settingsSchema } from "@/lib/settings";
import type { User } from "@/lib/server/auth";

const me: User = { id: 1, email: "1@x", isOwner: true, settings: settingsSchema.parse({}) };
const at = Date.parse("2026-06-01T12:00:00Z");
beforeEach(() => {
  run("DELETE FROM users");
  run("INSERT INTO users (id, email, password_hash, created_at) VALUES (1, '1@x', 'x', 0)");
  run("INSERT INTO bankrolls (id, user_id, name, currency, initial_balance, opened_at) VALUES (1, 1, 'Main', 'CZK', 0, 0)");
  ["Betano", "Chance", "Fortuna", "Kingsbet", "Tipsport", "MerkurXTip"].forEach((n, i) => run("INSERT INTO bookmakers (id, user_id, name) VALUES (?, 1, ?)", i + 1, n));
});
const bet = (stake: string, status = "won", placedAt = at) => saveBet(1, betSchema.parse({ bankrollId: 1, bookmakerId: 1, placedAt, type: "single", status, event: "A - B", odds: "2", stake }));
const money = (kind: string, amount: number, o: { when?: number; book?: number; label?: string; outside?: number } = {}) =>
  run("INSERT INTO transactions (user_id, bankroll_id, kind, amount, at, bookmaker_id, label, outside) VALUES (1, 1, ?, ?, ?, ?, ?, ?)", kind, amount, o.when ?? at, o.book ?? null, o.label ?? null, o.outside ?? 0);
const now = () => bankrollSummary(bankrollsOf(1)[0]);
const load = (text: string, o: Partial<CashOptions> = {}, commit = true) => importCash(me, text, { bankrollId: 1, payees: {}, replace: null, inAccounts: null, ...o }, commit);
/** Started with + deposited + profit - withdrawn, and the lines that say why it can differ. */
const adds = () => { const s = now(); expect(s.mismatch).toBe(0); expect(s.balance).toBe(s.initial_balance + s.deposits + s.profit - s.withdrawals + s.transfers + s.adjustments - s.costs + s.untracked); expect(balanceSeries(me, undefined).current).toBe(s.balance); return s; };

const FILE = `Account,Date,Payee,Notes,Category,Amount,Cleared
Bank,2026-01-25,Betano,,Betting,-500,Cleared
Bank,2026-01-25,Betano,,Betting,-500,Cleared
Bank,2026-02-03,Betano,first win,Betting,2150.50,Cleared
Bank,2026-02-04,Chance,,Betting,-1000,Cleared
Bank,2026-03-01,KingsBet,,Betting,-300,Cleared
Bank,2026-03-02,Merkur,,Betting,-200,Cleared
Bank,2026-03-03,synottip,,Betting,500,Cleared
Bank,2026-03-04,Tipster club,March,Betting,-900,Cleared
Bank,2026-03-05,Bistro,,Betting,-300,Cleared
Bank,2026-03-06,Split,,,0,Cleared
Bank,soon,Betano,,Betting,-1,Cleared
`;

describe("the balance", () => {
  it("is started with + deposited + profit - withdrawn", () => {
    run("UPDATE bankrolls SET initial_balance = 100000 WHERE id = 1");
    bet("500"); money("deposit", 20000); money("withdrawal", -30000);
    expect(adds()).toMatchObject({ balance: 140000, profit: 50000, deposits: 20000, withdrawals: 30000, untracked: 0 });
  });
  it("still adds up after any mix of entries, bets and checks", () => {
    let seed = 7;
    const rand = (n: number) => (seed = (seed * 48271) % 2147483647) % n;
    for (let i = 0; i < 120; i++) {
      const amount = 100 + rand(900_000), when = at - rand(100) * 86_400_000;
      [() => bet(String(1 + rand(900)), ["won", "lost", "void", "pending"][rand(4)], when), () => money("deposit", amount, { when, book: 1 + rand(6) }), () => money("withdrawal", -amount, { when }), () => money("adjustment", amount - 400_000, { when }),
        () => money("cost", -amount, { when, label: "casino", book: 2 }), () => money("cost", -amount, { when, label: "subscription", outside: 1 }), () => { if (i % 3 === 0) checkBalance(me, 1, new Decimal(rand(90_000))); }][rand(7)]();
    }
    expect(adds().bets).toBeGreaterThan(5);
  });
  it("reports an entry that no line accounts for", () => {
    run("PRAGMA ignore_check_constraints = ON");
    try { money("mystery", -4000000); } finally { run("PRAGMA ignore_check_constraints = OFF"); }
    expect(now()).toMatchObject({ balance: -4000000, mismatch: -4000000 });
  });
  it("follows the accounts and names the difference, which shrinks once it is explained", () => {
    bet("1000"); bet("50", "pending");
    checkBalance(me, 1, new Decimal(800)); // 1000 was expected with the open 50 in it
    expect(adds()).toMatchObject({ balance: 85000, available: 80000, untracked: -15000, profit: 100000 });
    money("cost", -6000, { label: "casino", book: 2 }); // older than the check, so it was part of the difference
    expect(adds()).toMatchObject({ balance: 85000, untracked: -9000, costs: 6000 });
    money("deposit", 10000, { when: Date.now() + 1000 }); // newer, so it moves the balance
    expect(adds()).toMatchObject({ balance: 95000, untracked: -9000 });
  });
});

describe("money at each bookmaker", () => {
  const book = (id: number) => accountsOf(1).find((a) => a.id === id)!, set = (amounts: Record<number, number | null>) => setAccounts(me, 1, Object.entries(amounts).map(([id, v]) => ({ bookmakerId: Number(id), inAccount: v })));
  const after = () => Date.now() + 60_000;
  it("starts from what was entered and follows bets, deposits and withdrawals", () => {
    bet("777"); run("UPDATE bets SET bookmaker_id = NULL"); // like the old spreadsheet
    bet("500"); bet("700", "pending");
    expect(book(1)).toMatchObject({ balance: null, available: null, open: 70000 });
    set({ 1: 2000000, 2: 400000 });
    expect(book(1)).toMatchObject({ available: 2000000, balance: 2070000 });
    expect(adds()).toMatchObject({ balance: 2470000, available: 2400000, profit: 127700 });
    run("UPDATE bets SET status = 'won', profit = 62300 WHERE status = 'pending'");
    expect(book(1)).toMatchObject({ available: 2132300, open: 0 }); // stake and winnings are back in the account
    money("deposit", 100000, { when: after(), book: 1 }); money("withdrawal", -50000, { when: after(), book: 2 }); money("cost", -10000, { when: after(), label: "casino", book: 2 }); money("cost", -90000, { when: after(), label: "subscription", outside: 1 });
    expect(book(1).available).toBe(2232300); expect(book(2).available).toBe(340000);
    expect(adds().balance).toBe(2232300 + 340000);
  });
  it("leaves profit alone and only notes a difference when there is one", () => {
    bet("1000"); set({ 1: 100000 });
    expect(all("SELECT 1 FROM balance_checks")).toHaveLength(0); // exactly what was expected
    set({ 1: 80000 }); set({ 1: 80000 });
    expect(all("SELECT 1 FROM balance_checks")).toHaveLength(1);
    expect(adds()).toMatchObject({ profit: 100000, balance: 80000, untracked: -20000 });
  });
  it("is not moved by money from before it was entered", () => {
    set({ 1: 80000 }); money("deposit", 50000, { book: 1 }); load(FILE);
    expect(book(1).available).toBe(80000); expect(adds().balance).toBe(80000);
  });
  it("can be cleared, and belongs to its bankroll", () => {
    bet("1000"); set({ 1: 80000, 2: 5000 }); set({ 1: 80000, 2: null });
    expect(book(2).balance).toBeNull(); expect(adds().balance).toBe(80000);
    expect(accountTotals(me, bankrollsOf(1)).map((a) => a.name)).toEqual(["Betano"]);
    expect(() => set({ 99: 1 })).toThrow(/bookmaker/);
  });
  it("needs no amount when every deposit is recorded", () => {
    money("deposit", 100000, { book: 1 }); bet("300"); bet("200", "pending");
    expect(book(1)).toMatchObject({ balance: 130000, available: 110000 });
  });
});

describe("costs", () => {
  it("never touch profit or ROI, and lower the balance only when paid from a bookmaker account", () => {
    bet("1000"); money("deposit", 50000);
    const before = computeMetrics(loadBets(me, {}).bets);
    money("cost", -90000, { label: "subscription", outside: 1 }); money("cost", -20000, { label: "casino", book: 2 });
    expect(computeMetrics(loadBets(me, {}).bets)).toEqual(before);
    expect(adds()).toMatchObject({ profit: 100000, yield: 100, balance: 130000, costs: 20000, spent: 110000 });
    expect(costsByLabel(me, [1])).toEqual([{ label: "subscription", spent: 90000 }, { label: "casino", spent: 20000 }]);
  });
});

describe("the import from Actual", () => {
  it("shows everything first and saves nothing until then", () => {
    const r = load(FILE, {}, false);
    expect(r).toMatchObject({ total: 9, added: 8, skipped: 1, duplicates: 0, repeated: 1, errorCount: 1 });
    expect(r.payees.find((p) => p.payee === "Bistro")).toMatchObject({ choice: "skip", out: 30000 });
    expect(r.errors[0]).toMatchObject({ line: 12 });
    expect(all("SELECT 1 FROM transactions")).toEqual([]);
    expect(get("SELECT 1 FROM bookmakers WHERE name = 'synottip'")).toBeUndefined();
  });
  it("saves money per bookmaker and costs apart from it", () => {
    load(FILE);
    expect(cashByBook(me, [1])).toEqual([
      { name: "Betano", deposits: 100000, withdrawals: 215050, net: 115050 }, { name: "synottip", deposits: 0, withdrawals: 50000, net: 50000 }, { name: "MerkurXTip", deposits: 20000, withdrawals: 0, net: -20000 },
      { name: "Kingsbet", deposits: 30000, withdrawals: 0, net: -30000 }, { name: "Chance", deposits: 100000, withdrawals: 0, net: -100000 }]);
    expect(adds()).toMatchObject({ deposits: 250000, withdrawals: 265050, profit: 0, costs: 0, spent: 90000 });
  });
  it("saves nothing twice, but keeps equal deposits of one day and new ones", () => {
    load(FILE);
    expect(load(FILE)).toMatchObject({ added: 0, duplicates: 8 });
    expect(load(`${FILE}Bank,2026-01-25,Betano,,Betting,-500,Cleared\n`)).toMatchObject({ added: 1, duplicates: 8 }); // a third one that day
    expect(all("SELECT 1 FROM transactions WHERE at = (SELECT min(at) FROM transactions)")).toHaveLength(3);
  });
  it("recognises a deposit that was recorded by hand", () => {
    money("deposit", 100000, { when: Date.parse("2026-02-04T18:00:00Z"), book: 2 });
    expect(load(FILE)).toMatchObject({ added: 7, duplicates: 1 });
  });
  it("takes the place of lump sums without a bookmaker and never counts both", () => {
    bet("3000"); money("withdrawal", -100000); money("withdrawal", -50000);
    const balance = now().balance, r = load(FILE, { inAccounts: new Decimal(balance).div(100) });
    expect(r.standIns.map((s) => s.replaced)).toEqual([true, true]);
    expect(adds()).toMatchObject({ balance, deposits: 250000, withdrawals: 265050, profit: 300000, untracked: balance - (250000 + 300000 - 265050) });
    expect(all("SELECT 1 FROM transactions WHERE replaced_by IS NOT NULL")).toHaveLength(2); // kept
    undoCash(me, get<{ batch: string }>("SELECT batch FROM transactions WHERE batch IS NOT NULL")!.batch);
    expect(adds()).toMatchObject({ balance, deposits: 0, withdrawals: 150000, untracked: 0 });
  });
  it("leaves a lump sum alone when asked, and lets the user name a payee", () => {
    money("withdrawal", -100000);
    load(FILE, { replace: [], payees: { Bistro: "cost:casino", "Tipster club": "skip", synottip: "book:5" } });
    expect(adds()).toMatchObject({ withdrawals: 365050, spent: 30000 });
    expect(cashByBook(me, [1]).at(-1)).toMatchObject({ name: null, withdrawals: 100000 });
    expect(() => load(FILE, { payees: { Bistro: "book:99" } })).toThrow(/Bistro/);
  });
  it("explains a whole history that only had lump sums before", () => {
    const books: [string, number, number][] = [["Betano", 50000, 120000], ["Chance", 30000, 25000], ["Fortuna", 20000, 15000], ["KingsBet", 8000, 7000], ["Tipsport", 500, 1000], ["Merkur", 1000, 500], ["synottip", 0, 500]];
    const text = ["date,payee,amount,notes", ...books.flatMap(([n, d, w]) => [`2026-02-01,${n},-${d},`, `2026-03-01,${n},${w},`]), "2026-04-01,Tipster club,-15000,"].join("\n");
    bet("100000"); money("withdrawal", -4000000); money("withdrawal", -3000000);
    expect(adds()).toMatchObject({ balance: 3000000, withdrawals: 7000000 });
    load(text, { inAccounts: new Decimal("30000") });
    const s = adds();
    expect(s).toMatchObject({ balance: 3000000, deposits: 10950000, withdrawals: 16900000, profit: 10000000, spent: 1500000 });
    expect(s.withdrawals - s.deposits + s.balance).toBe(8950000); // what the bookmakers really paid
    expect(s.untracked).toBe(8950000 - 10000000);
  });
  it("says which columns are missing", () => expect(() => load("day,who\n1,2")).toThrow(/date, payee, amount/));
  it("reads amounts and payees the way people write them", () => {
    expect(["6,000", "-1.234.567", "1 234,50", "−500 Kč", "1,234.5", "12.5", "x"].map((s) => parseMoney(s)?.toNumber() ?? null)).toEqual([6000, -1234567, 1234.5, -500, 1234.5, 12.5, null]);
    const books = all<{ id: number; name: string }>("SELECT id, name FROM bookmakers ORDER BY id");
    expect(["iFortuna.cz", "KINGSBET", "Merkur", "Tipster club s.r.o.", "Kasino", "Lidl", ""].map((p) => guessPayee(p, books))).toEqual(["book:3", "book:4", "book:6", "cost:subscription", "cost:casino", "skip", "skip"]);
  });
});
