import { handler } from "@/lib/server/api";
import { UserError } from "@/lib/server/auth";
import { run } from "@/lib/server/db";
import { CURRENCIES, settingsSchema } from "@/lib/settings";
import { Decimal, parseDecimal } from "@/lib/engine/money";

const URL_CNB = "https://www.cnb.cz/en/financial-markets/foreign-exchange-market/central-bank-exchange-rate-fixing/central-bank-exchange-rate-fixing/daily.txt";
/** Czech National Bank daily fixing. Nothing about the user is sent. */
export const POST = handler(async ({ user }) => {
  let text: string;
  try {
    const r = await fetch(URL_CNB, { signal: AbortSignal.timeout(10_000), cache: "no-store" });
    if (!r.ok) throw new Error(String(r.status));
    text = await r.text();
  } catch { throw new UserError("The Czech National Bank rates could not be loaded. Enter them by hand or try again.", 502); }
  const fxRates = { ...user.settings.fxRates };
  let found = 0;
  for (const line of text.split("\n").slice(2)) {
    const [, , amount, code, rate] = line.trim().split("|"), value = parseDecimal(rate);
    if (value && Number(amount) > 0 && code !== "CZK" && (CURRENCIES as readonly string[]).includes(code)) { fxRates[code] = new Decimal(value).div(amount).toFixed(); found++; }
  }
  if (!found) throw new UserError("The rate list had an unexpected format. Enter the rates by hand.", 502);
  const next = settingsSchema.parse({ ...user.settings, fxRates, fxUpdated: text.split("\n")[0].trim().slice(0, 40) });
  run("UPDATE users SET settings = ? WHERE id = ?", JSON.stringify(next), user.id);
  return next;
});
