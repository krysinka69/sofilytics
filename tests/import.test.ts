import { describe, expect, it } from "vitest";
import { detectDelimiter, parseCsv, toCsv } from "@/lib/import/csv";
import { guessMapping, isBetAnalytix, mapRows, parseDate, parseOdds, parseStatus, splitComment } from "@/lib/import/map";

const tz = "Europe/Prague";
const read = (text: string, order: "dmy" | "mdy" = "dmy") => {
  const [h, ...rows] = parseCsv(text);
  return mapRows(rows, guessMapping(h.cells), { timezone: tz, dateOrder: order, betAnalytix: isBetAnalytix(h.cells) });
};
const BAX = `"Date";"Type";"Sport";"Label";"Odds";"Stake";"State";"Bookmaker";"Tipster";"Category";"Competition";"BetType";"Closing";"EstimatedProbability";"Commission";"Bonus";"Live";"Freebet";"Cashout";"Eachway";"Comment"`;

describe("csv", () => {
  it("reads quotes, delimiters and newlines inside cells and keeps line numbers", () => {
    const rows = parseCsv('a;b\r\n"x;1";"say ""hi""\nthere"\r\n\r\n3;4');
    expect(rows.map((r) => r.cells)).toEqual([["a", "b"], ["x;1", 'say "hi"\nthere'], ["3", "4"]]);
    expect(rows.map((r) => r.line)).toEqual([1, 2, 5]);
  });
  it("detects delimiters and survives a round trip", () => {
    expect(detectDelimiter("a,b,c\n1;2")).toBe(",");
    const rows = [["a", "b"], ['q"x', "1;2"]];
    expect(parseCsv(toCsv(rows)).map((r) => r.cells)).toEqual(rows);
  });
});

describe("values", () => {
  it("reads dates in the user's timezone", () => {
    const want = Date.parse("2026-12-22T21:18:00Z");
    for (const d of ["22/12/2026 22:18", "2026-12-22 22:18", "22. 12. 2026 22:18", "22.12.26 22:18:00", "2026-12-22T21:18:00Z"]) expect(parseDate(d, "", tz, "dmy")).toBe(want);
    expect(parseDate("12/22/2026", "10:18 PM", tz, "mdy")).toBe(want);
    for (const d of ["31/02/2026", "22/13/2026", "yesterday", "2026-12-22 25:00"]) expect(parseDate(d, "", tz, "dmy")).toBeNull();
  });
  it("reads odds formats and results", () => {
    expect(["2,10", "+150", "-200", "3/2"].map((o) => parseOdds(o)?.toNumber())).toEqual([2.1, 2.5, 1.5, 2.5]);
    expect(parseOdds("0.5")).toBeNull();
    expect(["W", "Výhra", "HL", "refund", "?"].map(parseStatus)).toEqual(["won", "won", "half_lost", "void", null]);
  });
  it("takes the ticket number out of a comment", () => {
    expect(splitComment("HC: KH Torun -4.5 | ID 10000000001")).toEqual({ selection: "HC: KH Torun -4.5", ticket: "10000000001" });
    expect(splitComment("MW: Charros | ID -1000000002").ticket).toBe("-1000000002");
  });
});

describe("Bet-Analytix files", () => {
  it("joins selections to their accumulator", () => {
    const { bets, errors } = read(`${BAX}
"2026-10-03 12:53";"Combined";"";"Combined 2 Bets";"2.465";"200.00";"W";"Betano";"";"";"";"";"";"";"";"";"";"";"";"";"ID 10000000003"
"";"";"Handball";"A - B";"1.570";"";"W";"";"";"";"";"Match Winner";"";"";"";"";"";"";"";"";""
"";"";"Handball";"C - D";"1.570";"";"W";"";"";"";"";"Match Winner";"";"";"";"";"";"";"";"";""
"2026-10-02 16:10";"Simple";"Football";"E - F";"1.820";"300.00";"CASH";"Betano";"";"";"";"Asian Handicap";"";"";"";"";"Yes";"";"450.25";"";"AH: E -2.5 | ID 1"`);
    expect(errors).toEqual([]);
    expect(bets).toHaveLength(2);
    expect(bets[0]).toMatchObject({ type: "accumulator", odds: 24650, stake: 20000, externalId: "10000000003" });
    expect(bets[0].legs).toHaveLength(2);
    expect(bets[1]).toMatchObject({ status: "cashed_out", cashout: 45025, live: true, market: "Asian Handicap" });
  });
  it("reports a broken accumulator once and does not import half of it", () => {
    const { bets, errors } = read(`${BAX}
"2026-10-03 12:53";"Combined";"";"Combined 2 Bets";"2.4";"100";"W";"Betano";"";"";"";"";"";"";"";"";"";"";"";"";""
"";"";"Handball";"A - B";"abc";"";"W";"";"";"";"";"";"";"";"";"";"";"";"";"";""
"";"";"Handball";"C - D";"1.5";"";"W";"";"";"";"";"";"";"";"";"";"";"";"";"";""`);
    expect(bets).toEqual([]);
    expect(errors.map((e) => e.line)).toEqual([3, 4]);
  });
});

describe("other files", () => {
  it("reports every bad row with its line", () => {
    const { bets, errors } = read("Date,Event,Odds,Stake,Result\n2026-01-01,A - B,2.0,100,Won\nsoon,C - D,2.0,100,Won\n2026-01-01,E - F,zero,100,maybe\n");
    expect(bets).toHaveLength(1);
    expect(errors.map((e) => e.line)).toEqual([3, 4]);
    expect(errors[1].message).toMatch(/Odds.*Result|Result.*Odds/);
  });
  it("keeps the profit a file states when it disagrees with the odds", () => {
    const { bets } = read("Date,Event,Odds,Stake,Profit\n2026-01-01,A - B,2.0,100,95\n2026-01-01,C - D,2.0,100,-100\n");
    expect(bets[0]).toMatchObject({ status: "won", payoutOverride: 19500 });
    expect(bets[1]).toMatchObject({ status: "lost", payoutOverride: null });
  });
});
