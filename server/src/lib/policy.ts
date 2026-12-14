/**
 * Content rules for open "help nearby" requests.
 * Word lists are only a first line of defence; requests are also reportable and reviewed.
 * Words are matched whole, so "bombay" does not match "bomb".
 */

// Deliberately excludes everyday words with innocent meanings in India,
// e.g. "bullet" (the motorbike), "weed" (gardening), "drug store", "gin" (to count).
const PROHIBITED_WORDS = [
  "gun", "guns", "pistol", "revolver", "weapon", "weapons", "ammo", "ammunition",
  "explosive", "explosives", "bomb", "bombs", "dynamite", "gunpowder", "detonator",
  "ganja", "marijuana", "cannabis", "charas", "hashish", "cocaine", "heroin", "mdma", "lsd", "opium", "narcotics",
  "alcohol", "liquor", "daru", "beer", "beers", "whisky", "whiskey", "vodka", "rum", "wine", "brandy", "tequila",
];

// Carrying petrol or diesel in bottles or cans is restricted in India (petroleum safety rules,
// state bans on loose fuel sales). Asking a helper to buy and bring fuel is blocked by default.
// Asking for a push or tow to a fuel station is allowed.
const FUEL = String.raw`(?:petrol|diesel|fuel|gasoline|kerosene)`;
const NOT_A_PLACE = String.raw`(?!\s*(?:pump|pumps|station|stations|bunk|bunks|outlet))`;
const CONTAINER = String.raw`(?:bottles?|jerry\s?cans?|containers?|litres?|liters?|ltrs?|(?:a|one|two|plastic|metal|small|big|\d+)\s+cans?)`;
const FUEL_ERRAND_PATTERNS = [
  new RegExp(String.raw`\b(?:buy|bring|get|fetch|deliver|carry|purchase|arrange|refill)\b[^.!?\n]{0,40}\b${FUEL}\b${NOT_A_PLACE}`, "i"),
  new RegExp(String.raw`\b${FUEL}\b${NOT_A_PLACE}[^.!?\n]{0,25}\b${CONTAINER}\b`, "i"),
  new RegExp(String.raw`\b${CONTAINER}\b[^.!?\n]{0,15}\b${FUEL}\b${NOT_A_PLACE}`, "i"),
];

export type PolicyResult = { ok: true } | { ok: false; code: string; message: string };

export function checkHelpRequestText(text: string, options: { allowFuelErrands: boolean }): PolicyResult {
  const words = new Set(text.toLowerCase().match(/[a-z]+/g) ?? []);
  if (PROHIBITED_WORDS.some((word) => words.has(word))) {
    return {
      ok: false,
      code: "prohibited_item",
      message: "This request mentions something helpers cannot buy or carry (weapons, narcotics or alcohol). Please change it.",
    };
  }
  if (!options.allowFuelErrands && FUEL_ERRAND_PATTERNS.some((pattern) => pattern.test(text))) {
    return {
      ok: false,
      code: "fuel_errand_not_allowed",
      message:
        "For safety and legal reasons helpers cannot buy or carry petrol or diesel in bottles or cans. " +
        "Ask for a push or tow to the nearest fuel station, or a mechanic, instead.",
    };
  }
  return { ok: true };
}
