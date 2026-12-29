import { z } from "zod";
import { handler } from "@/lib/server/api";
import { UserError } from "@/lib/server/auth";
import { assertOwned } from "@/lib/server/bets";
import { commitFile, englishRow, readFile } from "@/lib/server/ingest";
import { detectDelimiter, parseCsv } from "@/lib/import/csv";
import { FIELDS, guessMapping, isBetAnalytix, type Field, type Mapping } from "@/lib/import/map";

const names = FIELDS.map((f) => f[0]) as [Field, ...Field[]];
const schema = z.object({
  action: z.enum(["inspect", "preview", "commit"]), text: z.string().min(1, "The file is empty").max(60_000_000, "The file is larger than 60 MB"),
  delimiter: z.string().length(1).optional(), dateOrder: z.enum(["dmy", "mdy"]).default("dmy"), mapping: z.partialRecord(z.enum(names), z.number().int().min(0)).optional(),
  bankrollId: z.number().int().optional(), withDuplicates: z.boolean().default(false),
});
export const POST = handler(async ({ user, req }) => {
  const b = schema.parse(await req.json());
  const delimiter = b.delimiter ?? detectDelimiter(b.text);
  if (b.action === "inspect") {
    const rows = parseCsv(b.text, delimiter);
    if (rows.length < 2) throw new UserError("The file needs a header row and at least one bet.");
    return { delimiter, header: rows[0].cells, sample: rows.slice(1, 4).map((r) => r.cells), rows: rows.length - 1, mapping: guessMapping(rows[0].cells), betAnalytix: isBetAnalytix(rows[0].cells) };
  }
  const mapping = (b.mapping ?? {}) as Mapping;
  const missing = FIELDS.filter(([k, , required]) => required && mapping[k] === undefined && !(k === "event" && mapping.selection !== undefined));
  if (missing.length) throw new UserError(`Choose a column for: ${missing.map((m) => m[1]).join(", ")}.`);
  const { bets, errors, states } = readFile(user, b.text, delimiter, mapping, b.dateOrder);
  if (b.action === "preview") {
    return { total: bets.length, fresh: states.filter((s) => s === "new").length, duplicates: states.filter((s) => s === "duplicate").length, errorCount: errors.length, errors: errors.slice(0, 200),
      rows: bets.slice(0, 100).map((x, i) => ({ ...englishRow(x), state: states[i] })) };
  }
  if (!b.bankrollId) throw new UserError("Choose a bankroll.");
  assertOwned(user.id, "bankrolls", b.bankrollId);
  const result = commitFile(user, bets, states, b.bankrollId, b.withDuplicates);
  return { ...result, errorCount: errors.length + result.errors.length, errors: [...result.errors, ...errors].slice(0, 1000) };
});
