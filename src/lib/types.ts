export type Question = {
  question_text: string;
  correct_answer: string;
  skill_category: string;
  // Which vocab pair this question was generated from — null for pairs
  // with no id (ad-hoc/unsaved lists). Used to record attempts against a
  // specific word for adaptive requizzing.
  vocab_pair_id: string | null;
  // Which tense/mood value (e.g. "preterite") this specific question
  // conjugates in — the AI reports this per question since it picks the
  // tense itself in a multi-tense quiz. Null for vocab/flip questions and
  // anything generated before this existed. Powers the "not sure which
  // tense?" reveal on the quiz screen.
  tense: string | null;
  // "Choose the tense" verb quizzes: true when the learner isn't told the
  // tense up front, so the label stays hidden until the answer is in. Absent
  // or false for every other question and older saved quizzes.
  tense_hidden?: boolean;
  // Grammar lists only: the word's label in the learner's own language
  // ("subject pronoun, I, 1st person, singular"), shown above the sentence.
  // Null for every other list type, flip questions and older saved quizzes.
  hint?: string | null;
};

// Curated list for the language picker dropdowns — the backend accepts
// any string (it's just interpolated into the Gemini prompt), so this is
// purely a UI convenience, not a hard constraint. Scoped to the near-term
// plan (English/Spanish/French/Portuguese) rather than a large speculative list —
// easy to extend later.
export const LANGUAGES = ["English", "Spanish", "French", "Portuguese"] as const;

export const DEFAULT_SOURCE_LANGUAGE = "English";
export const DEFAULT_TARGET_LANGUAGE = "Spanish";

// Matches core/cefr.py's CEFR_LEVEL_GUIDANCE keys and DEFAULT_CEFR_LEVEL.
// No profile system exists yet to supply a per-user default, so this is a
// flat default for now — once profiles exist, the default should come from
// a saved user preference instead.
export const CEFR_LEVELS = ["A1", "A2", "B1", "B2", "C1", "C2"] as const;
export type CefrLevel = (typeof CEFR_LEVELS)[number];
export const DEFAULT_CEFR_LEVEL: CefrLevel = "A1";

// Chosen when a list is saved (see pairs-review.tsx) — "Verb" unlocks a
// tense selector on Generate Quiz; "Grammar" (pronouns, prepositions,
// conjunctions, ...) gets context-rich questions instead of a one-detail
// sentence. Other types (e.g. Adjectives) can be added later without
// touching the conjugation-testing logic itself, which already fires
// automatically per-pair regardless of list type.
// Lowercased before being sent as SaveListRequest.list_type on the backend.
export const LIST_TYPES = ["Vocab", "Verb", "Grammar"] as const;
export type ListType = (typeof LIST_TYPES)[number];
export const DEFAULT_LIST_TYPE: ListType = "Vocab";

// Mirrors core/tenses.py's TENSES_BY_LANGUAGE — duplicated here rather than
// fetched, same pattern as CEFR_LEVELS above. Only shown on Generate Quiz
// for a "verb" list, and only for languages with an entry here (English,
// Spanish, French for now).
// Mirrors CONTRAST_PAIRS in the API's core/tenses.py: tense pairs a learner has to
// tell apart by meaning, so "choose the tense" quizzes make sense for them.
// A mood contrast (a subjunctive tense against any other) is always allowed.
const CONTRAST_PAIRS: Record<string, [string, string][]> = {
  Spanish: [["preterite", "imperfect"]],
  Portuguese: [["preterite", "imperfect"]],
  French: [["passe_compose", "imperfect"]],
};

export function canChooseTenseFor(language: string, tenses: string[]): boolean {
  const moodContrast = tenses.some((v) => v.endsWith("_subjunctive")) && tenses.some((v) => !v.endsWith("_subjunctive"));
  return moodContrast || (CONTRAST_PAIRS[language] ?? []).some(([a, b]) => tenses.includes(a) && tenses.includes(b));
}

export const TENSES_BY_LANGUAGE: Record<string, { value: string; native: string | null }[]> = {
  Spanish: [
    { value: "present", native: "presente" },
    { value: "preterite", native: "pretérito" },
    { value: "imperfect", native: "imperfecto" },
    { value: "future", native: "futuro" },
    { value: "conditional", native: "condicional" },
    { value: "present_subjunctive", native: "presente de subjuntivo" },
    { value: "past_subjunctive", native: "imperfecto de subjuntivo" },
    { value: "present_perfect", native: "pretérito perfecto" },
  ],
  Portuguese: [
    { value: "present", native: "presente" },
    { value: "preterite", native: "pretérito perfeito" },
    { value: "imperfect", native: "pretérito imperfeito" },
    { value: "pluperfect", native: "pretérito mais-que-perfeito" },
    { value: "future", native: "futuro" },
    { value: "conditional", native: "condicional" },
    { value: "present_subjunctive", native: "presente do conjuntivo" },
    { value: "past_subjunctive", native: "pretérito imperfeito do conjuntivo" },
    { value: "future_subjunctive", native: "futuro do conjuntivo" },
    { value: "personal_infinitive", native: "infinitivo pessoal" },
  ],
  English: [
    { value: "present_simple", native: null },
    { value: "past_simple", native: null },
    { value: "future_simple", native: null },
    { value: "present_continuous", native: null },
    { value: "past_continuous", native: null },
    { value: "present_perfect", native: null },
  ],
  French: [
    { value: "present", native: "présent" },
    { value: "passe_compose", native: "passé composé" },
    { value: "imperfect", native: "imparfait" },
    { value: "future", native: "futur simple" },
    { value: "conditional", native: "conditionnel" },
    { value: "present_subjunctive", native: "subjonctif présent" },
    { value: "past_subjunctive", native: "subjonctif passé" },
    { value: "pluperfect", native: "plus-que-parfait" },
  ],
};
