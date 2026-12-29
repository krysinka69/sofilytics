import { describe, expect, it } from "vitest";
import { guessLeague, readLeague } from "@/lib/leagues";
import { englishPick, withoutCode } from "@/lib/picks";
import { withSports } from "@/lib/filters";

const pick = (sport: string, known: string | null, market: string | null, selection: string, event = "Leeds United - Sunderland") => { const p = englishPick({ sport, known, market, selection, event }); return `${p.market} | ${p.selection}`; };

describe("markets and picks in English", () => {
  it.each([
    ["Basketball", "Total Game Points", null, "Počet bodů (včetně prodloužení) 169.5 : Více než 169.5", "Total Game Points | Over 169.5 points"],
    ["Basketball", "Total Game Points", null, "Méně než 53.5", "Total Game Points | Under 53.5 points"],
    ["Football", null, "Celkový počet tacklů", "Více než 31.5", "Total Tackles | Over 31.5 tackles"],
    ["Football", null, "Leeds United Celkový počet tacklů", "Více než 18.5", "Team Tackles | Leeds United over 18.5 tackles"],
    ["Football", null, "1. poločas Celkový počet vhazování", "Méně než 18.5", "Total Throw-ins | Under 18.5 throw-ins (1st half)"],
    ["Football", "Team Fouls", null, "Zápas: Betis Počet faulů : Méně než 11.5", "Team Fouls | Betis under 11.5 fouls"],
    ["Football", "Match Winner (1X2)", null, "Výsledek zápasu: 2", "Match Winner (1X2) | Sunderland"],
    ["Football", "Double Chance", null, "10", "Double Chance | Leeds United or draw"],
    ["Football", null, "Další gól (Gól 2)", "Sunderland", "Next Goal | Sunderland (2nd goal)"],
    ["Football", "Player Bet", null, "Bacher, Felix - počet střel: 1+", "Player Bet | Felix Bacher 1+ shots"],
    ["Football", null, "Bet Builder", "Výsledek zápasu: Leeds United + Oba týmy skórují: Ano", "Bet Builder | Leeds United to win + both teams to score"],
    ["Handball", "Draw no Bet", null, "Leeds United", "Draw No Bet | Leeds United"],
    ["Handball", "Handicap", null, "Handicap v zápasu 7.5: 1 +7.5", "Handicap | Leeds United +7.5"],
    ["Tennis", null, "Vítěz 1.setu", "Vítěz 1.setu: 2", "Set Winner | Sunderland (1st set)"],
    ["Tennis", null, "Přesný výsledek", "Přesný výsledek: 2:0", "Correct Score | 2:0"],
    ["Basketball", null, "Player Bet", "Thomas Walkup (DUB) méně než 4,5", "Player Bet | Thomas Walkup (DUB) under 4.5"],
    ["Basketball", null, "Player Bet", "Aaron Levarity Celkový počet bodů 10+ + Aaron Levarity 9+ points", "Player Bet | Aaron Levarity 10+ points + Aaron Levarity 9+ points"],
    ["Football", null, "Total Goals", "Méně než 2.75 (2.5, 3.0)", "Total Goals | Under 2.75 goals"],
    ["Football", "Asian Total Goals", "Asijský (Více než/Méně než) Počet gólů", "Více než 3", "Asian Total Goals | Over 3.0 goals"],
    ["Football", "Asian Total Goals", "Asijský (Více než/Méně než) Počet gólů", "Méně než 2.25", "Asian Total Goals | Under 2.25 goals"],
    ["Handball", null, "Sunderland Celkový počet gólů", "Více než 10", "Total Team Goals | Sunderland over 10.0 goals"],
    ["Football", "Asian Handicap", null, "Sunderland -0.25 (-0.0, -0.5)", "Asian Handicap | Sunderland -0.25"],
    ["Football", "Asian Total Goals", null, "Under 1 goals (1st half)", "Asian Total Goals | Under 1.0 goals (1st half)"],
    ["Football", "Match Winner (1X2)", null, "England Under 21", "Match Winner (1X2) | England Under 21"],
    ["Football", "Player Bet", null, "Felix Bacher 1+ shots", "Player Bet | Felix Bacher 1+ shots"],
    ["Basketball", "Handicap", null, "1 (-38.5)", "Handicap | Leeds United -38.5"],
    ["Ice hockey", "Handicap", null, "2 (+2,5)", "Handicap | Sunderland +2.5"],
    ["Football", "Asian Handicap", null, "2 (-1.5)", "Asian Handicap | Sunderland -1.5"],
    ["Football", "Asian Handicap", null, "Leeds United -1", "Asian Handicap | Leeds United -1.0"],
    ["Football", "Asian Handicap", null, "Sunderland 0", "Asian Handicap | Sunderland 0.0"],
    ["Football", "Asian Handicap", null, "Hannover 96 +2 (at 1-0)", "Asian Handicap | Hannover 96 +2.0 (at 1-0)"],
    ["Football", "Asian Handicap", null, "Sabadell U19 -1 (1st half)", "Asian Handicap | Sabadell U19 -1.0 (1st half)"],
    ["Football", "Asian Handicap", null, "SC Paderborn 07 -0.25", "Asian Handicap | SC Paderborn 07 -0.25"],
    ["Football", "Asian Handicap", null, "Řecko +1", "Asian Handicap | Řecko +1.0"],
    ["Football", "Asian Handicap", null, "Handicap v zápasu 1:0: 2", "Asian Handicap | Sunderland (handicap 1:0)"],
    ["Handball", "Handicap", null, "Handicap v zápasu 7: 1 +7", "Handicap | Leeds United +7.0"],
    ["Football", "Asian Handicap", null, "Lichtenštejnsko +0.25", "Asian Handicap | Lichtenštejnsko +0.25"],
    ["Football", null, "Lichý/Sudý počet gólů", "Lichý", "Odd/Even | Odd"],
    ["Dart", null, null, "Počet 180tek v zápasu: Více než 10.5", "Total 180s | Over 10.5 180s"],
    ["Football", null, "Něco úplně nového", "Možná", "Other | Něco úplně nového: Možná"],
  ])("%s %s %s: %s", (sport, known, market, selection, result) => {
    expect(pick(sport, known, market, selection)).toBe(result);
    const [m, s] = result.split(" | ");
    expect(pick(sport, null, m, s)).toBe(result); // reading it again changes nothing
  });
  it("drops only the short code in front", () => {
    expect([withoutCode("HC: KH Torun -4.5"), withoutCode("Zápas: Betis"), withoutCode(null)]).toEqual(["KH Torun -4.5", "Zápas: Betis", null]);
  });
});

describe("leagues", () => {
  it.each([
    ["Football", "1. Anglie", null, "England", "Premier League"], ["Football", "Premier League", null, "England", "Premier League"], ["Football", "Premier League", "Wales", "Wales", "Premier League (Wales)"],
    ["Football", "Rumunsko - pohár", null, "Romania", "Romanian cup"], ["Football", "1. Černá Hora", null, "Montenegro", "Montenegro, 1st division"], ["Football", "Liga mistrů", null, "Europe", "Champions League"],
    ["Basketball", "2. Španělsko - ženy", null, "Spain", "Spain, 2nd division women"], ["Tennis", "ITF Monastir, dvouhra", null, null, "ITF Monastir"],
  ])("reads %s %s", (sport, name, region, country, competition) => expect(readLeague(sport, name, region)).toEqual({ country, competition }));
  it.each([
    ["FC Barcelona - Real Sociedad", "Spain", "LaLiga"], ["Rio Ave FC - SL Benfica", "Portugal", "Primeira Liga"], ["Q.P.R. - Sheffield United", "England", "Championship"], ["Bayer 04 Leverkusen - RB Leipzig", "Germany", "Bundesliga"],
    ["Manchester City - SSC Neapol", "Europe", "European cup"], ["Wycombe - Arsenal U21", "England", "EFL Trophy"], ["Sabadell U19 - RCD Espanyol U19", "Spain", "Spain U19"], ["Francie - Švédsko", "International", "National teams"],
    ["Colonia Moscardo - AD Torrejon", "Spain", "Spain, other"], ["A - B", null, null],
  ])("places %s", (event, country, competition) => expect(guessLeague("Football", event)).toEqual({ country, competition }));
});

it("choosing a sport drops the markets of the others", () => {
  expect(withSports({ market: ["Football|Draw No Bet", "Handball|Draw No Bet", "Handicap"], competition: ["Football|@top"] }, ["Handball"])).toEqual({ sport: ["Handball"], market: ["Handball|Draw No Bet", "Handicap"], competition: [] });
});
