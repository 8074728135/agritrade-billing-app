import en from "./en.json";
import ta from "./ta.json";
import te from "./te.json";
import hi from "./hi.json";

export type AppLanguage = "en" | "ta" | "te" | "hi";

export const LANGUAGE_OPTIONS: ReadonlyArray<{ code: AppLanguage; label: string; nativeLabel: string }> = [
  { code: "en", label: "English", nativeLabel: "English" },
  { code: "ta", label: "Tamil", nativeLabel: "தமிழ்" },
  { code: "te", label: "Telugu", nativeLabel: "తెలుగు" },
  { code: "hi", label: "Hindi", nativeLabel: "हिन्दी" },
];

const DICTIONARIES: Record<AppLanguage, typeof en> = {
  en,
  ta,
  te,
  hi,
};

export function getDictionary(lang: AppLanguage) {
  return DICTIONARIES[lang] ?? en;
}

export function interpolate(template: string, vars: Record<string, string | number>): string {
  return Object.entries(vars).reduce(
    (acc, [key, value]) => acc.replaceAll(`{${key}}`, String(value)),
    template,
  );
}

export function getLocalizedProductName(
  product: { nameEn: string; nameTa: string; nameTe: string; nameHi: string },
  lang: AppLanguage,
): string {
  switch (lang) {
    case "ta":
      return product.nameTa || product.nameEn;
    case "te":
      return product.nameTe || product.nameEn;
    case "hi":
      return product.nameHi || product.nameEn;
    default:
      return product.nameEn;
  }
}
