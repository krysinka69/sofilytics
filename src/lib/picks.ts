/**
 * Turns a bookmaker's Czech market and pick into the short English ones Bet-Analytix uses:
 * "Počet bodů (včetně prodloužení) 169.5 : Více než 169.5" becomes "Total Game Points", "Over 169.5 points".
 * Text that is already English comes back unchanged, so it is safe to run twice.
 */
export interface PickInput { sport: string | null; market: string | null; selection: string | null; event: string; /** The market betano.py already recognised, which always wins. */ known?: string | null }
export interface Pick { market: string | null; selection: string | null }

const CZECH = /[ěščřžýáíéúůťďňó]|\b(?:gamy|zapas|remiza|ano|ne|domaci|hoste|nebo|celkem)\b/i;
const tidy = (s: string) => s.replace(/[\s\u00a0]+/g, " ").trim();
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** What is being counted, most specific first: how it is written, its English noun. */
const STATS: [RegExp, string][] = [
  [/střel\S* na (?:branku|bránu)|shots? on target/i, "shots on target"], [/střel(?!ec|í)|\bshots?\b/i, "shots"], [/ta[ck]kl|zákrok\S* (?:ve )?skluz|\btackles?\b/i, "tackles"],
  [/faul\S* získan|získan\S* faul/i, "fouls won"], [/faul|\bfouls?\b/i, "fouls"], [/vhazov|\baut(?:ů|y|ov)|throw-?ins?/i, "throw-ins"], [/\broh(?:ů|y|ov)|corners?/i, "corners"],
  [/žlut\S* kar|yellow card/i, "yellow cards"], [/červen\S* kar|red card/i, "red cards"], [/\bkar(?:et|t)|\bcards?\b/i, "cards"], [/ofsajd|offsides?/i, "offsides"],
  [/přihráv|\bpass(?:es)?\b/i, "passes"], [/zákrok|\bsaves?\b/i, "saves"], [/doskok|rebounds?/i, "rebounds"], [/asistenc|\bassists?\b/i, "assists"],
  [/trojk|tříbod|three-?pointers?/i, "three-pointers"], [/doběh|\bruns?\b/i, "runs"], [/dvojchyb|double faults?/i, "double faults"], [/\bes(?:a|o)?\b|\baces?\b/i, "aces"],
  [/\bgam(?:ů|y|ech)|her v (?:zápasu|setu)|\bgames\b/i, "games"], [/počet set|\bsets\b/i, "sets"], [/kill|zabití/i, "kills"], [/počet map|\bmaps\b/i, "maps"], [/\b180(?:tek|ky)/i, "180s"],
  [/počet kol|\brounds?\b/i, "rounds"], [/vyloučen|trest\S* minut|penalty minutes/i, "penalty minutes"], [/gól|branek|\bgoals?\b/i, "goals"], [/bod(?:ů|y)|\bpoints?\b/i, "points"],
];
const PERIODS: [RegExp, string][] = [[/(\d)\.\s*poloč\S*/i, "half"], [/(\d)\.\s*třetin\S*/i, "period"], [/(\d)\.\s*čtvrtin\S*/i, "quarter"], [/(\d)\.\s*set\S*/i, "set"], [/(\d)\.\s*map\S*/i, "map"]];
const nth = (n: string) => n + ({ 1: "st", 2: "nd", 3: "rd" }[n] ?? "th");
/** Everything that opens the "what is counted" part of a market, so whatever stands before it names a team or a player. */
const COUNTED = /(?:\s+-\s+)?(?:celkov\S*|celkem|počet|(?:více|méně) než|fauly?\b|střely?\b|tackly?\b|asistence|doskoky|body\b|góly?\b)/i;
/** "Méně než 2.75 (2.5, 3.0)" spells out the two lines an Asian total is split between. */
const LINE = /^(více|méně|over|under)(?:\s+než)?\s+([\d.,]+)(?:\s*\([\d.,\s]+\))?$/i;

/** The same after an Asian handicap: "Nottingham -0.25 (-0.0, -0.5)". */
const SPLIT = /(?<=\s[+-]\d+(?:\.\d+)?)\s*\([+-]?\d+\.\d+,\s+[+-]?\d+\.\d+\)$/;
/** "Over 3 goals" reads as a line only when it says 3.0. Without a counted word it may be a team, like "England Under 21". */
const WHOLE = new RegExp(`(?<=\\b(?:over|under) )\\d+(?= (?:${[...new Set(STATS.map(([, noun]) => noun))].join("|")})\\b)`, "gi");
/** So does a whole handicap: "Leeds -1" is -1.0, also before "(1st half)" or "(at 1-0)". */
const dotted = (s: string) => s.replace(/(?<=^|\s)(?:[+-]\d+|0)(?=$|\s\()/, "$&.0");

/** "Bacher, Felix" to "Felix Bacher". */
const person = (s: string) => s.replace(/^([^,]+), ([^,]+)$/, "$2 $1");
const teamsOf = (event: string) => event.split(/\s+(?:-|–|—|vs\.?)\s+/).map((t) => t.trim());
const flat = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** Loose on purpose: the fixture says "Real Betis Balompie" where the market says "Real Betis". */
const isTeam = (name: string, event: string) => teamsOf(event).some((t) => { const a = flat(t), b = flat(name); return b.length > 2 && (a.includes(b) || b.includes(a)); });

interface Phrase { selection: string; market: string | null }

/** One market with one pick. `about` is a market name already in English, which tells what is counted when the pick doesn't. */
function phrase(sport: string | null, rawMarket: string, rawPick: string, event: string, about: string): Phrase {
  let m = tidy(rawMarket).replace(/^zápas: /i, ""), period = "", periodOf = "";
  const [home, away = ""] = teamsOf(event);
  for (const [re, word] of PERIODS) { const hit = re.exec(m); if (hit) { period = ` (${nth(hit[1])} ${word})`; periodOf = word; m = tidy(m.replace(re, " ")); break; } }
  m = tidy(m.replace(/\((?:včetně|vč\.|zákl)[^)]*\)|včetně (?:extra inningů|prodloužení)|do rozhodnutí/gi, " "));
  // "Asijský (Více než/Méně než) Počet gólů" names no team, only the kind of line.
  m = tidy(m.replace(/\((?:více|méně) než\s*\/\s*(?:více|méně) než\)|(?<!\S)asijsk\S*/gi, " "));
  // "Thomas Walkup (DUB) méně než 4.5" has the player in the pick itself.
  const whole = tidy(rawPick).replace(/^zápas: /i, "").replace(/celkov\S*\s+počet\s+(\S+)\s+(\d+\+)/gi, (all, what: string, n: string) => { const noun = STATS.find(([re]) => re.test(what))?.[1]; return noun ? `${n} ${noun}` : all; });
  const lead = /^(\S.*?)\s+((?:více|méně)\s+než\s+[\d.,]+)$/i.exec(whole), pick = lead ? lead[2] : whole, football = sport === "Football";
  const side = (code: string): string => ({ 1: home, 2: away, 0: "Draw", x: "Draw", 10: `${home} or draw`, "1x": `${home} or draw`, "02": `${away} or draw`, x2: `${away} or draw`, 12: `${home} or ${away}` })[code.toLowerCase()] ?? code;
  const word = (s: string) => /^ano$/i.test(s) ? "Yes" : /^ne$/i.test(s) ? "No" : /^remíza$/i.test(s) ? "Draw" : /^lich[ýáé](?!\p{L})/iu.test(s) ? "Odd" : /^sud[ýáé](?!\p{L})/iu.test(s) ? "Even" : s.replace(/\s*(?:nebo|\/)\s*remíza$/i, " or draw").replace(/^remíza\s*(?:nebo|\/)\s*(.+)$/i, "$1 or draw").replace(/ nebo /gi, " or ");

  // Handicaps: "Handicap v zápasu -15.5: 1 (-15.5)", "…: 1 +7.5", "…: Brest (-1.5)", or just "Brest -1.5"
  if (/handicap/i.test(m)) {
    const own = /^(.*?)\s*\(?([+-]?\d+(?:[.,]\d+)?)\)?$/.exec(pick), three = /(\d+:\d+)/.exec(m);
    const selection = three && /^[012x]$/i.test(pick) ? `${side(pick)} (handicap ${three[1]})` : own?.[1] ? `${side(own[1])} ${own[2].replace(",", ".")}` : side(pick);
    return { market: football ? "Asian Handicap" : "Handicap", selection: dotted(selection + period) };
  }

  const stat = STATS.find(([re]) => re.test(m))?.[1] ?? null, noun = stat ?? STATS.find(([re]) => re.test(about))?.[1] ?? null;
  const line = LINE.exec(pick), opens = COUNTED.exec(m), before = opens ? m.slice(0, opens.index) : stat || CZECH.test(m) ? "" : m;
  // Betano names a player market after one player and puts the one that was picked in the pick: "… Fauly získané: Rayan Cherki: 2+"
  const picked = /^(.+?):\s*(\d+\+)$/.exec(pick), plus = picked?.[2] ?? /^\d+\+$/.exec(pick)?.[0];
  const subject = person(tidy((picked?.[1] ?? lead?.[1] ?? before).replace(/[-–:\s]+$/, "")));
  const named = subject && !/^(?:hosté|domácí)$/i.test(subject) ? subject : /^domácí/i.test(subject) ? home : subject ? away : "";
  if (plus) {
    const what = noun === "fouls" && /spáchan/i.test(m) ? "fouls committed" : noun;
    return { market: "Player Bet", selection: [named, plus, what].filter(Boolean).join(" ") + period };
  }
  if (line) {
    const over = /^(?:více|over)/i.test(line[1]), text = `${over ? "over" : "under"} ${line[2].replace(",", ".").replace(/^\d+$/, "$&.0")}${noun ? ` ${noun}` : ""}`;
    const team = !!named && isTeam(named, event);
    return { market: noun && total(noun, sport, team ? "team" : named ? "player" : null, periodOf), selection: (named ? `${named} ${text}` : cap(text)) + period };
  }

  if (/^\s*vyhraje zápas nebo povede o (\d+)/i.test(m)) return { market: football ? "Match Winner (1X2)" : "Match Winner", selection: `${side(pick)} to win or lead by ${/povede o (\d+)/i.exec(m)![1]}` };
  if (/oba týmy|obě strany|každý z týmů/i.test(m)) return { market: "Both Teams to Score", selection: word(pick) + period };
  if (/vstřelí gól|střelec/i.test(m)) return { market: "Player Bet", selection: `${person(pick)} to score${period}` };
  if (/postoup/i.test(m)) return { market: "To Qualify", selection: side(pick) };
  if (/další gól|(\d+)\. gól/i.test(m)) { const n = /(\d+)/.exec(m)?.[1]; return { market: "Next Goal", selection: word(side(pick)) + (n ? ` (${nth(n)} goal)` : "") }; }
  if (/první gól/i.test(m)) return { market: "First Goal", selection: word(side(pick)) };
  if (/přesný (?:výsledek|počet)/i.test(m)) return { market: "Correct Score", selection: pick + period };
  if (/lich|sud(?:ý|á|é)/i.test(m)) return { market: "Odd/Even", selection: word(pick) + period };
  if (/poločas\s*\/|poločas a (?:zápas|konec)/i.test(m)) return { market: "HT/FT", selection: pick };
  if (/umístění|celkov\S* vítěz|vítěz (?:soutěže|turnaje|závodu)/i.test(m)) return { market: sport === "Formula 1" ? "Race Winner" : "Outright Winner", selection: person(pick) };
  if (/dvojtip|dvojitá šance/i.test(m)) return { market: "Double Chance", selection: word(side(pick)) + period };
  if (/bez remízy/i.test(m)) return { market: "Draw No Bet", selection: side(pick) + period };
  if (/výsledek|vítěz/i.test(m)) return { market: periodOf === "set" ? "Set Winner" : periodOf === "half" ? (period.includes("1st") ? "1st Half" : "2nd Half") : period ? "Period Winner" : football ? "Match Winner (1X2)" : "Match Winner", selection: word(side(pick)) + period };
  return { market: null, selection: word(/winner|chance|draw no bet/i.test(about) ? side(pick) : pick) + period };
}

/** The market name for a count, using the names Bet-Analytix has where it has one. */
function total(noun: string, sport: string | null, whose: "team" | "player" | null, period: string): string {
  if (whose === "player") return "Player Bet";
  const name = cap(noun).replace(/ (\w)/g, (x) => x.toUpperCase());
  if (noun === "cards" || noun === "yellow cards" || noun === "red cards") return "Card Markets";
  if (noun === "goals") return whose ? "Total Team Goals" : "Total Goals";
  if (noun === "points") return whose ? "Total Team Points" : sport?.startsWith("Basketball") ? (period === "half" ? "Total Game Points 1st Half" : "Total Game Points") : sport === "Volleyball" ? "Total Match Points" : "Total Points";
  if (noun === "games") return "Total Match Games";
  return `${whose ? "Team" : "Total"} ${name}`;
}

/** Bet-Analytix writes some names differently for each sport; here one market has one name. */
const SAME: Record<string, string> = { "draw no bet": "Draw No Bet", "both teams to score": "Both Teams to Score", "bet builder": "Bet Builder" };
const same = (m: string) => SAME[m.toLowerCase()] ?? m;
/** The pick often repeats its market first: "Vítěz zápasu: 1". The last colon with a space after it divides them. */
function divide(s: string): [string, string] | null {
  const at = s.search(/\s*:\s(?!.*:\s)/);
  return at < 0 ? null : [s.slice(0, at), s.slice(at).replace(/^\s*:\s*/, "")];
}
const looksLikeMarket = (s: string) => CZECH.test(s) || /handicap/i.test(s);

export function englishPick({ sport, market, selection, event, known }: PickInput): Pick {
  const raw = market ? tidy(market) : null, text = selection ? tidy(selection).replace(SPLIT, "").replace(WHOLE, "$&.0") : "", given = known || (raw && !CZECH.test(raw) ? raw : null), about = given ?? "";
  if (raw === "Other" && !known) return { market: raw, selection: text || null }; // already read once, and not understood
  if (raw === "Bet Builder" || / \+ .*:/.test(text) && text.includes(":")) {
    const parts = text.split(/ \+ (?=\S)/).map((p) => {
      const [m, pick] = divide(p) ?? ["", p], player = /^(.+?):\s*(.+)$/.exec(m); // "… Fauly získané: Rayan Cherki" + "2+"
      const done = phrase(sport, player && !/^zápas$/i.test(player[1]) ? player[1] : m, player && !/^zápas$/i.test(player[1]) ? `${player[2]}: ${pick}` : pick, event, "");
      if (done.market === "Both Teams to Score") return done.selection === "Yes" ? "both teams to score" : "not both teams to score";
      return done.market?.startsWith("Match Winner") ? `${done.selection} to win` : done.selection;
    });
    return { market: same(given && given !== "Bet Builder" ? given : "Bet Builder"), selection: cap(parts.map((p, i) => (i && /^(?:Over|Under)\b/.test(p) ? p.charAt(0).toLowerCase() + p.slice(1) : p)).join(" + ")) };
  }
  if (!text) return { market: raw && CZECH.test(raw) ? phrase(sport, raw, "", event, "").market ?? "Other" : raw && same(raw), selection: null };
  const halves = divide(text), own = halves && looksLikeMarket(halves[0]) ? halves : null;
  const player = !own && halves && /^\d+\+$/.test(halves[1]); // "Alvaro Fidalgo: 3+"
  const coded = /handicap/i.test(about) && /^[12]\s*\([+-]?\d+(?:[.,]\d+)?\)$/.test(text); // "1 (-2,5)": the first team, -2.5
  const m = own ? own[0] : raw && CZECH.test(raw) ? raw : coded ? about : "", pick = own ? own[1] : text;
  if (!m && !CZECH.test(pick) && !player && !LINE.test(pick) && !/^(?:[012x]|10|02|12|1x|x2)$/i.test(pick)) return { market: given && same(given), selection: /handicap/i.test(about) ? dotted(text) : text };
  const done = phrase(sport, m, pick, event, about);
  // A count for a named player is a player bet even where the name was filed under the match's totals.
  const name = done.market === "Player Bet" && about.startsWith("Total ") ? "Player Bet" : given ?? done.market ?? "Other";
  return { market: same(name), selection: name === "Other" && raw && CZECH.test(raw) ? `${raw}: ${pick}` : /handicap/i.test(name) ? dotted(done.selection) : done.selection };
}

/** Picks in a Bet-Analytix export can start with a short code: "HC: KH Torun -4.5". */
export const withoutCode = (selection: string | null) => selection?.replace(/^[A-Z][A-Z0-9/+]{0,5}:\s+(?=\S)/, "") || null;
