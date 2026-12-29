import { STATUSES, type Status } from "@/lib/engine/settle";
import type { BetView } from "@/lib/server/bets";
import { STATUS_LABEL, type Format } from "./format";
import type { Choice } from "./menus";
import { cx, type Note } from "./ui";

const COLOR: Record<Status, string> = { pending: "bg-warn", won: "bg-pos", half_won: "bg-pos/55", lost: "bg-neg", half_lost: "bg-neg/55", void: "bg-faint", cashed_out: "bg-[var(--s1)]" };
/** The same colours for lines and outlines. */
export const RESULT_LINE: Record<Status, string> = { pending: "var(--warn)", won: "#0ea05a", half_won: "#0ea05a", lost: "#e0301f", half_lost: "#e0301f", void: "var(--faint)", cashed_out: "var(--s1)" };
const Dot = ({ status }: { status: Status }) => <i className={cx("size-2 shrink-0 rounded-full", COLOR[status])} />;
export const StatusText = ({ status }: { status: Status }) => <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><Dot status={status} />{STATUS_LABEL[status]}</span>;
/** What sets a bet apart from an ordinary one, next to its name wherever bets are listed. */
export function BetTags({ bet }: { bet: Pick<BetView, "live" | "freebet" | "side" | "isDemo"> }) {
  const tags = [bet.live && "Live", bet.freebet && "Free bet", bet.side === "lay" && "Lay", bet.isDemo && "Demo"].filter((t) => t !== false);
  return tags.map((t) => <span key={t} className="shrink-0 border border-field px-1.5 text-xs whitespace-nowrap text-ink">{t}</span>);
}
export const STATUS_CHOICES = STATUSES.map((s): Choice => [s, STATUS_LABEL[s], <Dot key={s} status={s} />, RESULT_LINE[s]]);
/** The message after a bet is saved or settled, in the colour of its result. A lost free bet costs nothing, but it is still a loss. */
export function betNote(b: BetView, f: Format, done?: string): Note {
  const open = b.profit === null, made = b.profit || (b.status.endsWith("won") ? 1 : b.status.endsWith("lost") ? -1 : 0);
  return {
    text: open && done ? done : STATUS_LABEL[b.status], detail: !open && done ? `${b.event}. ${done}` : b.event,
    amount: b.profit ? f.money(b.profit, true, b.currency) : undefined, tone: made > 0 ? "win" : made < 0 ? "loss" : "plain",
  };
}
