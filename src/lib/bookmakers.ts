export const DEFAULT_BOOKMAKERS = ["Betano", "Fortuna", "Tipsport", "Chance", "SazkaBet", "MerkurXTip", "Kingsbet", "Bet365", "Pinnacle", "Unibet"];
export const SYNC_SOURCES = [
  ["bax", "Bet-Analytix"], ["betano", "Betano"], ["fortuna", "Fortuna"], ["chance", "Chance"], ["kingsbet", "Kingsbet"],
] as const;
export type SyncSource = (typeof SYNC_SOURCES)[number][0];
