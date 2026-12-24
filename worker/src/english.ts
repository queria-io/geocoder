// The address in romaji, written from the smallest part to the largest ("1-1-1 Marunouchi, Chiyoda-ku, Tokyo").
// The names come from the romaji columns of the Address Base Registry. When any part of the matched address
// has no romaji there, the whole English address is null rather than a mix of scripts
import type { StructuredAddress } from "./address";

/** Romaji of each name part, keyed as in StructuredAddress. chome holds the chome number ("1") */
export type Roma = Partial<
  Record<"pref" | "county" | "city" | "ward" | "oaza_cho" | "chome" | "koaza", string | null>
>;

export const LANGUAGES = ["ja", "en"] as const;
export type Language = (typeof LANGUAGES)[number];

/** The address in the requested language. An address without romaji stays in Japanese */
export const addressIn = (language: Language, ja: string, en: string | null): string =>
  language === "en" ? (en ?? ja) : ja;

const NAMES = ["pref", "county", "city", "ward", "oaza_cho", "chome", "koaza"] as const;
const NUMBERS = ["blk_num", "rsdt_num", "rsdt_num2", "prc_num1", "prc_num2", "prc_num3"] as const;

const has = (v: string | null | undefined): v is string =>
  v !== null && v !== undefined && v !== "";

export const englishAddress = (sa: StructuredAddress, roma: Roma): string | null => {
  // Kyoto street names have no romaji in the registry
  if (has(sa.kyoto_st)) return null;
  const parts = NAMES.filter((k) => has(sa[k]));
  if (parts.length === 0 || parts.some((k) => !has(roma[k]))) return null;
  const name = (k: (typeof NAMES)[number]) => (has(sa[k]) ? (roma[k] ?? null) : null);
  const numbers = NUMBERS.map((k) => sa[k]).filter(has);
  const chome = name("chome");
  const oaza = name("oaza_cho");
  // "1-chome" follows the town name when no block number follows it
  const town = [
    name("koaza"),
    chome !== null && numbers.length === 0 ? `${oaza ?? ""} ${chome}-chome`.trim() : oaza,
  ].filter(has);
  const head = [chome, ...numbers].filter(has);
  const first =
    numbers.length > 0 && town.length > 0
      ? [`${head.join("-")} ${town[0]}`, ...town.slice(1)]
      : numbers.length > 0
        ? [head.join("-"), ...town]
        : town;
  return [...first, name("ward"), name("city"), name("county"), name("pref")]
    .filter(has)
    .join(", ");
};
