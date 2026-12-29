import { z } from "zod";
import { handler } from "@/lib/server/api";
import { betsFor, buildWhere, resolveTarget, targetSchema } from "@/lib/server/bets";
import { filterFromParams } from "@/lib/filters";
import { toCsv } from "@/lib/import/csv";
import { toXlsx } from "@/lib/server/xlsx";
import { localParts } from "@/lib/engine/time";
import { fromMinor, fromOddsInt } from "@/lib/engine/money";

const HEADER = ["Date", "Type", "Side", "Sport", "Country", "Competition", "Event", "Market", "Selection", "Odds", "Stake", "Result", "Payout", "Profit", "Cashout", "Bonus", "Commission", "Closing odds", "CLV %",
  "Probability", "EV %", "Bookmaker", "Bankroll", "Currency", "Live", "Freebet", "Tipster", "Category", "Tags", "Notes", "Ticket ID", "Selections"];
const schema = z.object({ format: z.enum(["csv", "xlsx"]), target: targetSchema });
export const POST = handler(async ({ user, req }) => {
  const { format, target } = schema.parse(await req.json());
  const where = "ids" in target ? { sql: "b.user_id = ? AND b.id IN (SELECT value FROM json_each(?))", params: [user.id, JSON.stringify(resolveTarget(user, target, filterFromParams))] } : buildWhere(user, filterFromParams(new URLSearchParams(target.query)));
  const tz = user.settings.timezone, m = (v: number | null) => (v === null ? null : fromMinor(v).toNumber()), o = (v: number | null) => (v === null ? null : fromOddsInt(v).toNumber());
  const rows = betsFor(user, where).map((b) => {
    const l = localParts(b.placedAt, tz), minute = String(new Date(b.placedAt).getUTCMinutes()).padStart(2, "0");
    return [`${l.date} ${String(l.hour).padStart(2, "0")}:${minute}`, b.type, b.side, b.sport, b.country, b.competition, b.event, b.market, b.selection, o(b.odds), m(b.stake), b.status, m(b.payout), m(b.profit), m(b.cashout), m(b.bonus),
      b.commission, o(b.closingOdds), b.clv === null ? null : b.clv / 10_000, b.probability, b.ev === null ? null : b.ev / 10_000, b.bookmaker, b.bankroll, b.currency, b.live ? "Yes" : null, b.freebet ? "Yes" : null, b.tipster, b.category,
      b.tags.join(", "), b.notes, b.externalId ?? null, b.legs.map((x) => `${x.event} | ${x.market ?? ""} | ${x.selection ?? ""} | ${fromOddsInt(x.odds)} | ${x.status}`).join("\n") || null];
  });
  const name = `bets-${localParts(Date.now(), tz).date}.${format}`;
  return format === "csv"
    ? new Response(toCsv([HEADER, ...rows]), { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"` } })
    : new Response(toXlsx([HEADER, ...rows]), { headers: { "content-type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "content-disposition": `attachment; filename="${name}"` } });
});
