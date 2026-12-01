import type { ShiftType } from "@/domain/types";
import shiftSymbolArtwork from "./shift-symbol-artwork.json";

export const SHIFT_SYMBOLS = [
  {
    id: "coff",
    label: "Pause",
    path: shiftSymbolArtwork.coff,
  },
  {
    id: "rise",
    label: "Sonnenaufgang",
    path: shiftSymbolArtwork.rise,
  },
  {
    id: "sun",
    label: "Sonne",
    path: shiftSymbolArtwork.sun,
  },
  { id: "moon", label: "Mond", path: shiftSymbolArtwork.moon },
  { id: "home", label: "Zuhause", path: shiftSymbolArtwork.home },
  {
    id: "call",
    label: "Telefon",
    path: shiftSymbolArtwork.call,
  },
  {
    id: "case",
    label: "Koffer",
    path: shiftSymbolArtwork.case,
  },
  {
    id: "book",
    label: "Buch",
    path: shiftSymbolArtwork.book,
  },
  {
    id: "list",
    label: "Aufgaben",
    path: shiftSymbolArtwork.list,
  },
  {
    id: "team",
    label: "Team",
    path: shiftSymbolArtwork.team,
  },
  {
    id: "time",
    label: "Uhr",
    path: shiftSymbolArtwork.time,
  },
  {
    id: "med",
    label: "Arztkoffer",
    path: shiftSymbolArtwork.med,
  },
  {
    id: "ambu",
    label: "Rettungswagen",
    path: shiftSymbolArtwork.ambu,
  },
  {
    id: "cash",
    label: "Geld",
    path: shiftSymbolArtwork.cash,
  },
  {
    id: "palm",
    label: "Urlaub",
    path: shiftSymbolArtwork.palm,
  },
  {
    id: "hosp",
    label: "Krankenhaus",
    path: shiftSymbolArtwork.hosp,
  },
  {
    id: "tool",
    label: "Werkzeug",
    path: shiftSymbolArtwork.tool,
  },
  {
    id: "star",
    label: "Stern",
    path: shiftSymbolArtwork.star,
  },
  {
    id: "smil",
    label: "Smiley",
    path: shiftSymbolArtwork.smil,
  },
] as const;

export type ShiftSymbolId = (typeof SHIFT_SYMBOLS)[number]["id"];

const SYMBOLS_BY_ID = new Map(SHIFT_SYMBOLS.map((symbol) => [symbol.id, symbol]));

export const DEFAULT_SHIFT_SYMBOLS: Readonly<Record<ShiftType, ShiftSymbolId>> = {
  EARLY: "rise",
  LATE: "sun",
  NIGHT: "moon",
  DAY: "home",
  TRAINING: "book",
  VACATION: "palm",
  SICK: "med",
  FREE: "star",
  CUSTOM: "time",
};

export function shiftSymbolDefinition(value: string) {
  return SYMBOLS_BY_ID.get(value as ShiftSymbolId) ?? null;
}

export function isShiftSymbolId(value: string): value is ShiftSymbolId {
  return SYMBOLS_BY_ID.has(value as ShiftSymbolId);
}
