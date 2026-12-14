import * as Localization from "expo-localization";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

import { ApiError } from "./api";
import { TENSES_BY_LANGUAGE } from "./types";
import { en } from "./translations/en";
import { es } from "./translations/es";
import { fr } from "./translations/fr";
import { pt } from "./translations/pt";

export const LOCALES = ["en", "es", "fr", "pt"] as const;
export type Locale = (typeof LOCALES)[number];

const TRANSLATIONS: Record<Locale, Record<string, string>> = { en, es, fr, pt };

// English names for each UI language — sent to the server so AI-written
// text (the tailored quiz feedback) comes back in the language the user
// reads the app in, not the language they're studying.
export const LOCALE_NAMES: Record<Locale, string> = {
  en: "English",
  es: "Spanish",
  fr: "French",
  pt: "Portuguese",
};

// No manual override — the app just follows the device's own language.
// There's no Settings UI for this (deliberately: it's a set-once,
// rarely-revisited preference, and the device already has a perfectly
// good answer for what language someone reads in), so there's nothing to
// persist here either — just detect once, at launch.
function detectDeviceLocale(): Locale {
  const tag = Localization.getLocales()[0]?.languageCode;
  if (tag === "es" || tag === "fr" || tag === "pt") return tag;
  return "en";
}

type I18nState = {
  locale: Locale;
  // Looks up `key` in the current locale, falling back to English if
  // missing there — replaces {param} placeholders with values from
  // `params` (e.g. t("signed_in_as", { email }) for "Signed in as {email}").
  t: (key: string, params?: Record<string, string | number>) => string;
  // A language's name ("Spanish") in the UI language ("Español", "Espagnol").
  // Stored and API values stay English; only what's shown is translated.
  // lower: for use mid-sentence, where Spanish and French don't capitalise.
  languageName: (language: string, lower?: boolean) => string;
  // "Vocab" | "Verb" | "Grammar" in the UI language.
  listTypeName: (listType: string) => string;
  // A tense's display name: its name in the UI language, plus the target
  // language's own term in brackets when that differs ("Preterite (pretérito)").
  tenseLabel: (language: string, tenseValue: string) => string;
  // Turns any error thrown by an API call into text in the UI language.
  // Server messages are English, so known ones are mapped and anything else
  // falls back to `fallbackKey` instead of leaking raw English.
  errorText: (error: unknown, fallbackKey?: string) => string;
};

const I18nContext = createContext<I18nState | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale] = useState<Locale>(() => detectDeviceLocale());

  const t = useCallback(
    (key: string, params?: Record<string, string | number>) => {
      const template = TRANSLATIONS[locale][key] ?? TRANSLATIONS.en[key] ?? key;
      if (!params) return template;
      return Object.entries(params).reduce(
        (text, [paramKey, value]) => text.replace(`{${paramKey}}`, String(value)),
        template
      );
    },
    [locale]
  );

  const languageName = useCallback(
    (language: string, lower = false) => {
      const text = TRANSLATIONS[locale][`language_${language.toLowerCase()}`] ?? language;
      return lower ? text.toLocaleLowerCase(locale) : text;
    },
    [locale]
  );

  const listTypeName = useCallback(
    (listType: string) => TRANSLATIONS[locale][`list_type_${listType.toLowerCase()}`] ?? listType,
    [locale]
  );

  const tenseLabel = useCallback(
    (language: string, tenseValue: string) => {
      const generic = TRANSLATIONS[locale][`tense_${tenseValue}`] ?? tenseValue;
      const native = TENSES_BY_LANGUAGE[language]?.find((tense) => tense.value === tenseValue)?.native;
      if (!native) return generic;
      const plain = (text: string) =>
        text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase();
      return plain(native) === plain(generic) ? generic : `${generic} (${native})`;
    },
    [locale]
  );

  const errorText = useCallback(
    (error: unknown, fallbackKey = "error_generic") => {
      const text = (key: string) => TRANSLATIONS[locale][key] ?? TRANSLATIONS.en[key] ?? key;
      // fetch() itself failed (offline, server unreachable): not an ApiError.
      if (!(error instanceof ApiError)) return text("error_network");
      const message = error.message.toLowerCase();
      if (message.includes("invalid login credentials")) return text("error_invalid_login");
      if (message.includes("email not confirmed")) return text("error_email_not_confirmed");
      if (message.includes("already registered") || message.includes("already exists")) {
        return text("error_account_exists");
      }
      if (message.includes("password should") || message.includes("weak password")) {
        return text("error_weak_password");
      }
      if (message.includes("code is invalid")) return text("error_code_invalid");
      if (error.status === 429 || message.includes("rate limit")) return text("error_too_many");
      if (error.status === 404) return text("error_not_found");
      if (error.status === 502 || message.includes("gemini")) return text("error_ai_unavailable");
      return text(fallbackKey);
    },
    [locale]
  );

  const value = useMemo(
    () => ({ locale, t, languageName, listTypeName, tenseLabel, errorText }),
    [locale, t, languageName, listTypeName, tenseLabel, errorText]
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used within a LocaleProvider");
  }
  return ctx;
}
