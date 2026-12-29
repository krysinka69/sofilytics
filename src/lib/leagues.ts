/** Which country a competition belongs to and what it is called, from the bookmaker's Czech name or, failing that, from the two clubs. */
import { CLUBS } from "./clubs";

const flat = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Czech name, English name, and the adjective for "Spanish leagues". */
const COUNTRIES: [string, string, string?][] = [
  ["Anglie", "England", "English"], ["Španělsko", "Spain", "Spanish"], ["Itálie", "Italy", "Italian"], ["Německo", "Germany", "German"], ["Francie", "France", "French"], ["Nizozemsko", "Netherlands", "Dutch"],
  ["Portugalsko", "Portugal", "Portuguese"], ["Skotsko", "Scotland", "Scottish"], ["Turecko", "Turkey", "Turkish"], ["Dánsko", "Denmark", "Danish"], ["Polsko", "Poland", "Polish"], ["Česko", "Czechia", "Czech"], ["Slovensko", "Slovakia", "Slovak"],
  ["Belgie", "Belgium", "Belgian"], ["Rakousko", "Austria", "Austrian"], ["Švýcarsko", "Switzerland", "Swiss"], ["Norsko", "Norway", "Norwegian"], ["Švédsko", "Sweden", "Swedish"], ["Finsko", "Finland", "Finnish"], ["Island", "Iceland", "Icelandic"],
  ["Řecko", "Greece", "Greek"], ["Kypr", "Cyprus", "Cypriot"], ["Chorvatsko", "Croatia", "Croatian"], ["Srbsko", "Serbia", "Serbian"], ["Slovinsko", "Slovenia", "Slovenian"], ["Rumunsko", "Romania", "Romanian"], ["Bulharsko", "Bulgaria", "Bulgarian"],
  ["Ukrajina", "Ukraine", "Ukrainian"], ["Rusko", "Russia", "Russian"], ["Maďarsko", "Hungary", "Hungarian"], ["Andorra", "Andorra", "Andorran"], ["Wales", "Wales", "Welsh"], ["Irsko", "Ireland", "Irish"], ["Severní Irsko", "Northern Ireland"], ["Lucembursko", "Luxembourg"], ["Malta", "Malta", "Maltese"],
  ["Albánie", "Albania", "Albanian"], ["Černá Hora", "Montenegro", "Montenegrin"], ["Bosna a Hercegovina", "Bosnia and Herzegovina", "Bosnian"], ["Bosna", "Bosnia and Herzegovina", "Bosnian"], ["Severní Makedonie", "North Macedonia"], ["Makedonie", "North Macedonia"], ["Kosovo", "Kosovo"], ["Moldavsko", "Moldova", "Moldovan"], ["Bělorusko", "Belarus", "Belarusian"],
  ["Litva", "Lithuania", "Lithuanian"], ["Lotyšsko", "Latvia", "Latvian"], ["Estonsko", "Estonia", "Estonian"], ["Gruzie", "Georgia", "Georgian"], ["Arménie", "Armenia", "Armenian"], ["Ázerbájdžán", "Azerbaijan"], ["Kazachstán", "Kazakhstan"], ["Uzbekistán", "Uzbekistan"], ["Faerské ostrovy", "Faroe Islands"], ["San Marino", "San Marino"], ["Gibraltar", "Gibraltar"],
  ["Mexiko", "Mexico", "Mexican"], ["USA", "United States", "American"], ["Kanada", "Canada", "Canadian"], ["Brazílie", "Brazil", "Brazilian"], ["Argentina", "Argentina", "Argentinian"], ["Chile", "Chile", "Chilean"], ["Bolívie", "Bolivia", "Bolivian"], ["Kolumbie", "Colombia", "Colombian"], ["Peru", "Peru", "Peruvian"], ["Ekvádor", "Ecuador", "Ecuadorian"], ["Uruguay", "Uruguay", "Uruguayan"], ["Paraguay", "Paraguay", "Paraguayan"], ["Venezuela", "Venezuela", "Venezuelan"],
  ["Kostarika", "Costa Rica", "Costa Rican"], ["Guatemala", "Guatemala"], ["Honduras", "Honduras"], ["Salvador", "El Salvador"], ["Panama", "Panama"], ["Nikaragua", "Nicaragua"], ["Jamajka", "Jamaica", "Jamaican"], ["Portoriko", "Puerto Rico"], ["Surinam", "Suriname"], ["Dominikánská republika", "Dominican Republic"],
  ["Austrálie", "Australia", "Australian"], ["Nový Zéland", "New Zealand"], ["Japonsko", "Japan", "Japanese"], ["Jižní Korea", "South Korea", "South Korean"], ["Čína", "China", "Chinese"], ["Hongkong", "Hong Kong"], ["Tchaj-wan", "Taiwan", "Taiwanese"], ["Vietnam", "Vietnam", "Vietnamese"], ["Thajsko", "Thailand", "Thai"], ["Indonésie", "Indonesia", "Indonesian"], ["Malajsie", "Malaysia", "Malaysian"], ["Singapur", "Singapore"], ["Filipíny", "Philippines"], ["Indie", "India", "Indian"], ["Myanmar", "Myanmar"], ["Kambodža", "Cambodia", "Cambodian"], ["Mongolsko", "Mongolia", "Mongolian"],
  ["Izrael", "Israel", "Israeli"], ["Saúdská Arábie", "Saudi Arabia", "Saudi"], ["Katar", "Qatar", "Qatari"], ["Spojené arabské emiráty", "United Arab Emirates"], ["SAE", "United Arab Emirates"], ["Kuvajt", "Kuwait", "Kuwaiti"], ["Bahrajn", "Bahrain"], ["Jordánsko", "Jordan", "Jordanian"], ["Irák", "Iraq", "Iraqi"], ["Írán", "Iran", "Iranian"], ["Sýrie", "Syria", "Syrian"], ["Libanon", "Lebanon", "Lebanese"], ["Omán", "Oman"],
  ["Alžírsko", "Algeria", "Algerian"], ["Egypt", "Egypt", "Egyptian"], ["Maroko", "Morocco", "Moroccan"], ["Tunisko", "Tunisia", "Tunisian"], ["Jihoafrická republika", "South Africa", "South African"], ["JAR", "South Africa", "South African"], ["Nigérie", "Nigeria", "Nigerian"], ["Ghana", "Ghana"], ["Keňa", "Kenya", "Kenyan"], ["Uganda", "Uganda", "Ugandan"], ["Etiopie", "Ethiopia", "Ethiopian"], ["Tanzanie", "Tanzania"], ["Senegal", "Senegal"], ["Guinea", "Guinea"], ["Malawi", "Malawi"], ["Rwanda", "Rwanda"], ["Kamerun", "Cameroon"], ["Benin", "Benin"], ["Madagaskar", "Madagascar"], ["Komory", "Comoros"], ["Pobřeží slonoviny", "Ivory Coast"],
];
/** Not countries, but filed like them. */
export const EUROPE = "Europe", WORLD = "International";
const ADJECTIVE = new Map(COUNTRIES.map(([, en, adj]) => [en, adj]));
export const countryGroup = (country: string) => country === EUROPE ? "European cups" : country === WORLD ? "International" : ADJECTIVE.get(country) ? `${ADJECTIVE.get(country)} leagues` : `Leagues in ${country}`;
const UEFA = new Set(["England", "Spain", "Italy", "Germany", "France", "Netherlands", "Portugal", "Scotland", "Turkey", "Denmark", "Poland", "Czechia", "Slovakia", "Belgium", "Austria", "Switzerland", "Norway", "Sweden", "Finland", "Iceland", "Greece", "Cyprus", "Croatia", "Serbia", "Romania", "Bulgaria", "Ukraine", "Hungary", "Andorra", "Wales", "Israel"]);

/** Football divisions by their own names. */
const DIVISIONS: Record<string, string[]> = {
  England: ["Premier League", "Championship", "League One", "League Two", "National League"], Spain: ["LaLiga", "LaLiga 2", "Primera Federación"], Italy: ["Serie A", "Serie B", "Serie C"], Germany: ["Bundesliga", "2. Bundesliga", "3. Liga"],
  France: ["Ligue 1", "Ligue 2", "Championnat National"], Netherlands: ["Eredivisie", "Eerste Divisie"], Portugal: ["Primeira Liga", "Liga Portugal 2"], Scotland: ["Scottish Premiership", "Scottish Championship"], Turkey: ["Süper Lig", "TFF 1. Lig"], Denmark: ["Danish Superliga", "Danish 1st Division"],
  Poland: ["Ekstraklasa", "I liga"], Czechia: ["Chance Liga", "Chance Národní Liga"], Slovakia: ["Niké Liga"], Belgium: ["Belgian Pro League"], Austria: ["Austrian Bundesliga"], Switzerland: ["Swiss Super League"], Norway: ["Eliteserien"], Sweden: ["Allsvenskan", "Superettan"],
  Greece: ["Super League Greece"], Cyprus: ["Cypriot First Division"], Croatia: ["HNL"], Serbia: ["Serbian SuperLiga"], Mexico: ["Liga MX"], Brazil: ["Brasileirão", "Brasileirão Série B"], "United States": ["MLS"], Argentina: ["Liga Profesional"], Chile: ["Chilean Primera División"], Bolivia: ["Bolivian Primera División"],
};
const CUPS: Record<string, string> = { England: "English cups", Spain: "Copa del Rey", Italy: "Coppa Italia", Germany: "DFB-Pokal", France: "Coupe de France", Netherlands: "KNVB Beker", Portugal: "Taça de Portugal", Czechia: "MOL Cup" };
const cupName = (c: string) => CUPS[c] ?? `${ADJECTIVE.get(c) ?? c} cup`;
/** A league named without its country, where the name can only mean one. */
const BY_DIVISION = new Map(Object.entries(DIVISIONS).flatMap(([country, names]) => names.map((competition) => [flat(competition), { country, competition }] as const)));
BY_DIVISION.set("la liga", { country: "Spain", competition: "LaLiga" });
/** The leagues behind "Top leagues", by sport. */
export const TOP: Record<string, string[]> = { Football: ["England", "Spain", "Italy", "Germany", "France"].map((c) => DIVISIONS[c][0]), Basketball: ["NBA", "EuroLeague"], "Ice hockey": ["NHL"] };
const INTERNATIONAL: [RegExp, string, string][] = [
  [/liga mistr|champions league/i, "Champions League", EUROPE], [/evropsk\S* liga|europa league/i, "Europa League", EUROPE], [/konferenční|conference league/i, "Conference League", EUROPE], [/liga národů|nations league/i, "Nations League", WORLD],
  [/euroliga|euroleague/i, "EuroLeague", EUROPE], [/eurocup/i, "EuroCup", EUROPE], [/fiba europe/i, "FIBA Europe Cup", EUROPE], [/libertadores/i, "Copa Libertadores", WORLD], [/sudamericana/i, "Copa Sudamericana", WORLD],
  [/mistrovství světa|\bms\b|world cup/i, "World Cup", WORLD], [/mistrovství evropy|\bme\b|european championship/i, "European Championship", WORLD], [/přátelsk|friendl/i, "Friendlies", WORLD],
];
const ordinal = (n: number) => `${n}${["st", "nd", "rd"][n - 1] ?? "th"}`;
/** Longest first, so "Severní Irsko" is not read as "Irsko". */
const BY_LENGTH = COUNTRIES.flatMap(([cs, en]) => [[flat(cs), en], [flat(en), en]] as const).sort((a, b) => b[0].length - a[0].length);
const countryIn = (text: string) => { const t = ` ${flat(text).replace(/[^a-z0-9]+/g, " ")} `; return BY_LENGTH.find(([name]) => t.includes(` ${name.replace(/[^a-z0-9]+/g, " ")} `))?.[1] ?? null; };

export interface League { country: string | null; competition: string | null }

/** "1. Černá Hora", "Rumunsko - pohár", "1. Rumunsko - muži", "Anglie: Premier League", "Ž - Guwahati Masters, dvouhra". */
export function readLeague(sport: string | null, name: string, region?: string | null): League {
  const text = name.replace(/\s+/g, " ").trim(), all = `${region ?? ""} ${text}`;
  const women = /^ž[\s-]|\([žw]\)|(?:^|[\s-])žen(?:y)?(?![a-zá-ž])|\bwom[ae]n\b/i.test(text), youth = /\bu-?\s?(\d\d)\b/i.exec(text)?.[1], tail = (youth ? ` U${youth}` : "") + (women ? " women" : "");
  const world = INTERNATIONAL.find(([re]) => re.test(text));
  if (world && !countryIn(region ?? "")) return { country: world[2], competition: world[1] + tail };
  const country = countryIn(all), tier = Number(/^(\d)\.\s/.exec(text.replace(/^ž\s*-\s*/i, ""))?.[1] ?? 0);
  const rest = text.replace(/^ž\s*-\s*/i, "").replace(/^\d\.\s*/, "").replace(/\s*-?\s*(?:muži|ženy|women|men)(?![a-zá-ž])|\([žw]\)/gi, "").replace(/,?\s*dvouhra/i, "").replace(/čtyřhra/i, "doubles").trim();
  if (!country) {
    const home = sport === "Football" && !tail ? BY_DIVISION.get(flat(rest)) : undefined;
    return home ?? { country: null, competition: rest ? rest + tail : null };
  }
  if (/pohár|\bcup\b/i.test(text)) return { country, competition: (sport === "Football" ? cupName(country) : `${ADJECTIVE.get(country) ?? country} cup`) + tail };
  const own = sport === "Football" && !tail && tier ? DIVISIONS[country]?.[tier - 1] : undefined;
  if (own) return { country, competition: own };
  // What is left once the country is taken out: nothing for "1. Rumunsko", a real name for "Anglie: Premier League".
  const known = countryIn(rest), bare = known ? rest.split(/\s*[-:,]\s*/).filter((p) => countryIn(p) !== known || flat(p).split(" ").length > 3).join(", ") : rest;
  if (bare && !/^(?:sk|skupina|západ|východ|sever|jih)\b/i.test(bare) && !/^u-?\s?\d\d$/i.test(bare)) return { country, competition: (BY_DIVISION.get(flat(bare)) ?? { country }).country === country ? bare : `${bare} (${country})` };
  return { country, competition: `${country}${tier ? `, ${ordinal(tier)} division` : ""}${tail}` };
}

/** The country of a league typed by hand, where its name gives it away. */
export const countryOf = (sport: string | null, competition: string | null) => (competition ? readLeague(sport, competition).country : null);

const YOUTH = /\bu-?(\d\d)\b/i, WOMEN = /\((?:ž|w)\)/i;
const NOISE = new Set("fc cf afc cfc sc ssc ss sd ud cd rcd rc ad as ac us sv bc if ik bk fk sk nk hnk ks kv gks ogc osc vfb vfl tsg fsv tsv svw acf ca cs csm pfc acs ce ue losc cp hsc adr sl rb scu scd bsc ksk ab gd lr sr boldklub fodbold".split(" "));
/** "FC Bayern Mnichov" and "Bayern Mnichov U19 (Ž)" both become "bayern mnichov". */
export function clubKey(name: string): string {
  const words = flat(name.replace(YOUTH, " ").replace(WOMEN, " ")).replace(/\b([a-z])\.(?=[a-z]\b)/g, "$1").replace(/\./g, " ").split(/\s+/).filter(Boolean);
  const kept = words.filter((w) => !NOISE.has(w) && !/^\d+$/.test(w));
  return (kept.length ? kept : words).join(" ");
}
interface Club { country: string; tier: number }
const CLUB = new Map<string, Club>();
for (const [country, tiers] of Object.entries(CLUBS)) for (const [tier, list] of [[0, tiers.any], [1, tiers[1]], [2, tiers[2]]] as const) for (const n of list?.split(",") ?? []) CLUB.set(clubKey(n), { country, tier });
const NATIONS = new Map(COUNTRIES.flatMap(([cs, en]) => [[flat(cs), en], [flat(en), en]]));
function club(name: string): (Club & { reserve: boolean }) | null {
  const key = clubKey(name), whole = CLUB.get(key);
  if (whole) return { ...whole, reserve: false };
  const first = / (?:b|c|2|ii)$/.test(flat(name).replace(/\s*\((?:z|w)\)/g, "").trim()) ? CLUB.get(key.replace(/ (?:b|c|ii)$/, "")) : undefined;
  return first ? { ...first, tier: 0, reserve: true } : null;
}

/** What the two names alone say. Two clubs of one division are taken to have met in it; a cup match between them can't be told apart. */
export function guessLeague(sport: string | null, event: string): League {
  const none: League = { country: null, competition: null }, sides = event.split(/\s+(?:-|–|—|vs\.?)\s+/);
  if (sides.length !== 2) return none;
  const youth = YOUTH.exec(event)?.[1], tail = (youth ? ` U${youth}` : "") + (WOMEN.test(event) ? " women" : "");
  const bare = sides.map((s) => flat(s.replace(YOUTH, "").replace(WOMEN, "").replace(/3x3/i, "")).trim());
  if (bare.every((s) => NATIONS.has(s))) return { country: WORLD, competition: tail ? `National teams${tail}` : "National teams" };
  if (sport !== "Football") return none;
  const [a, b] = sides.map(club);
  if (!a || !b) return none;
  if (a.country !== b.country) return UEFA.has(a.country) && UEFA.has(b.country) && a.tier === 1 && b.tier === 1 && !tail ? { country: EUROPE, competition: "European cup" } : none;
  const country = a.country, other = `${country}, other`;
  // An under-21 side against a first team only happens in the EFL Trophy.
  if (youth && YOUTH.test(sides[0]) !== YOUTH.test(sides[1])) return { country, competition: country === "England" ? "EFL Trophy" : other };
  if (tail) return { country, competition: country + tail };
  if (a.tier && a.tier === b.tier) return { country, competition: DIVISIONS[country]?.[a.tier - 1] ?? other };
  return { country, competition: a.tier && b.tier ? cupName(country) : other };
}
