import { z } from "zod";
import { parseDecimal, toMinor } from "../engine/money";
import { CURRENCIES } from "../settings";

export const bankrollBody = z.object({
  name: z.string().trim().min(1, "Enter a name").max(80), currency: z.enum(CURRENCIES),
  initialBalance: z.string().transform((v, ctx) => { const d = parseDecimal(v || "0"); if (!d || d.abs().gt(1e10)) { ctx.addIssue({ code: "custom", message: "Starting balance must be a number" }); return z.NEVER; } return toMinor(d); }),
  archived: z.boolean().default(false),
});
