import * as Haptics from "expo-haptics";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import {
  Keyboard,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableWithoutFeedback,
  View,
} from "react-native";
import Animated, {
  LinearTransition,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from "react-native-reanimated";

import { BackButton } from "@/components/back-button";
import { CefrLevelPicker } from "@/components/cefr-level-picker";
import { InsightCard, InsightSkeleton } from "@/components/insight-card";
import { LanguageSummary } from "@/components/language-picker";
import { ProgressBar } from "@/components/progress-bar";
import { GenerateTitle } from "@/components/generate-title";
import { PressButton } from "@/components/press-button";
import { IconLabel, PlayIcon } from "@/components/tab-icons";
import { colors, shared } from "@/constants/styles";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { LOCALE_NAMES, useI18n } from "@/lib/i18n";
import { quizDirection, useMode } from "@/lib/mode-context";
import { usePairs, type VocabPair } from "@/lib/pairs-context";
import { useQuiz } from "@/lib/quiz-context";
import { getAdaptiveQuizzesEnabled, getLanguagePairSettings } from "@/lib/settings-storage";
import { chunk, dedupePairs, sample, stripLeadingArticle } from "@/lib/text";
import { DEFAULT_CEFR_LEVEL, TENSES_BY_LANGUAGE, canChooseTenseFor, type CefrLevel, type Question } from "@/lib/types";

const BATCH_SIZE = 5;
const DEFAULT_QUIZ_LENGTH = 15;

type QuizInsight = {
  message: string | null;
  // Real "typed → correct" answers from the last quiz that the message is
  // based on, built server-side (not quoted by the AI).
  examples: string[];
  // One sentence telling the question writer what skill to exercise — sent
  // only with a "Target My Mistakes" quiz. Null when the AI sees no clear
  // pattern.
  focus: string | null;
  targetedPairIds: string[];
};

// The main Generate button: a sparkle that spins and swells while the button
// is held down and settles back on release, on top of the button's own dip.
function GenerateButton({
  label,
  disabled,
  onPress,
}: {
  label: string;
  disabled: boolean;
  onPress: () => void;
}) {
  const held = useSharedValue(0);
  const sparkleStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${held.get() * 90}deg` }, { scale: 1 + held.get() * 0.35 }],
  }));
  return (
    <PressButton
      style={[shared.primaryButton, shared.generateQuizButton, disabled && shared.primaryButtonDisabled]}
      disabled={disabled}
      onPressIn={() => held.set(withSpring(1, { damping: 10, stiffness: 220 }))}
      onPressOut={() => held.set(withSpring(0, { damping: 6, stiffness: 180 }))}
      onPress={onPress}
    >
      <IconLabel
        icon={
          <Animated.View style={sparkleStyle}>
            <PlayIcon size={24} color="white" />
          </Animated.View>
        }
      >
        <Text style={shared.primaryButtonText}>{label}</Text>
      </IconLabel>
    </PressButton>
  );
}

export default function GenerateQuiz() {
  const router = useRouter();
  const { t, locale, errorText, languageName, tenseLabel } = useI18n();
  const { pairs, sourceLanguage: listSource, targetLanguage: listTarget, listType, savedListId, listName } = usePairs();
  const { mode: languageMode } = useMode();
  // The list's direction is only which column comes first; the quiz itself
  // always asks for the language being learned (see quizDirection).
  const { sourceLanguage, targetLanguage, reversed } = quizDirection(languageMode, listSource, listTarget);
  const { userId } = useAuth();
  const { startQuiz } = useQuiz();
  // A quiz asks each word at most once, so the count can't exceed the number
  // of distinct words — the box stops there instead of accepting a number the
  // quiz would quietly ignore.
  const maxQuestions = dedupePairs(pairs).length;
  const [countText, setCountText] = useState(String(Math.min(maxQuestions, DEFAULT_QUIZ_LENGTH)));
  // Defaults from Settings' per-language pair settings (device-local), but
  // changing it here only affects this one quiz — it's never written back
  // to the stored default.
  const [cefrLevel, setCefrLevel] = useState<CefrLevel>(DEFAULT_CEFR_LEVEL);
  // Only meaningful for a "Verb" list — defaults to just that language's
  // present tense (the first entry in TENSES_BY_LANGUAGE), since present
  // tense is the most useful starting point for most learners. One or more
  // tenses: with several, each question is assigned one of them and the
  // quiz screen names it above the sentence (or, in "choose" mode below,
  // keeps it hidden until the answer is in).
  const [verbTenses, setVerbTenses] = useState<string[]>(() => {
    const first = TENSES_BY_LANGUAGE[targetLanguage]?.[0]?.value;
    return first ? [first] : [];
  });
  // "Choose the tense": the tense is not shown, so the sentence has to signal
  // which of the selected tenses it needs. Needs two or more to choose between.
  const [chooseTense, setChooseTense] = useState(false);
  // Vocab-only reversed-direction mode — shows the target word and asks for
  // its source-language translation. Not offered for verb lists.
  const [flip, setFlip] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [insight, setInsight] = useState<QuizInsight | null>(null);
  const [insightLoading, setInsightLoading] = useState(false);
  // Questions written so far, out of the total this quiz needs — drives the
  // real progress shown while generating.
  const [progress, setProgress] = useState({ done: 0, total: 0 });

  const tenseOptions = TENSES_BY_LANGUAGE[targetLanguage] ?? [];
  const quizTenses = listType === "Verb" ? verbTenses : [];
  // "Choose the tense" is offered for a mood contrast or a listed contrast pair
  // such as preterite/imperfect (see canChooseTenseFor in types.ts).
  const canChooseTense = canChooseTenseFor(targetLanguage, quizTenses);
  const verbMode = canChooseTense && chooseTense ? "choose" : "conjugate";

  // Toggles one tense in the selection, keeping the list in the language's own
  // order and never letting it go empty (a verb quiz needs at least one).
  function toggleTense(value: string) {
    // A firmer tap when a tense switches on, a lighter tick when it switches off.
    (verbTenses.includes(value)
      ? Haptics.selectionAsync()
      : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
    ).catch(() => {});
    setVerbTenses((current) => {
      const next = current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
      if (next.length === 0) return current;
      return tenseOptions.map((tense) => tense.value).filter((v) => next.includes(v));
    });
  }

  useEffect(() => {
    getLanguagePairSettings(sourceLanguage, targetLanguage).then((settings) =>
      setCefrLevel(settings.cefrLevel)
    );
  }, [sourceLanguage, targetLanguage]);

  // Fetched fresh each time this screen opens, using the default quiz length
  // — not tied to later edits to countText, so typing in the count field
  // doesn't fire repeat Gemini calls. Only runs at all when adaptive
  // quizzes are enabled in Settings, and only shows anything once the
  // backend confirms the list's last completed quiz had enough wrong
  // answers to analyze (see MIN_WRONG_ANSWERS_FOR_INSIGHT in api/main.py).
  useEffect(() => {
    if (!userId || !savedListId) return;
    let cancelled = false;
    (async () => {
      const adaptiveEnabled = await getAdaptiveQuizzesEnabled();
      if (!adaptiveEnabled || cancelled) return;
      setInsightLoading(true);
      try {
        const initialCount = Math.max(1, Math.min(pairs.length, DEFAULT_QUIZ_LENGTH));
        const result = await apiRequest<{
          available: boolean;
          message: string | null;
          examples: string[];
          focus: string | null;
          targeted_pair_ids: string[];
        }>(
          `/lists/${savedListId}/quiz-insight?count=${initialCount}&language=${LOCALE_NAMES[locale]}`
        );
        if (!cancelled && result.available) {
          setInsight({
            message: result.message,
            examples: result.examples,
            focus: result.focus,
            targetedPairIds: result.targeted_pair_ids,
          });
        }
      } catch {
        // best-effort — insight is a nice-to-have, never blocks quiz generation
      } finally {
        if (!cancelled) setInsightLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, savedListId, pairs.length]);

  const requestedCount = Math.max(1, Math.min(parseInt(countText, 10) || 1, maxQuestions));
  const cannotGenerate = pairs.length < 3;

  async function handleGenerate(mode: "similar" | "targeted" = "similar") {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {
      // No-op on platforms/devices without haptic support (e.g. web).
    });
    setIsGenerating(true);
    setError(null);
    try {
      let selectedPairs: VocabPair[];
      if (mode === "targeted" && insight) {
        // Reuses the pair ids from the insight call already made when this
        // screen loaded — no second Gemini call needed. If the requested
        // count was raised since then, or fewer targeted pairs exist than
        // requested, fill the rest from the remainder of the list.
        const targetedIds = new Set(insight.targetedPairIds);
        const targeted = pairs.filter((p) => p.id && targetedIds.has(p.id));
        if (targeted.length >= requestedCount) {
          selectedPairs = targeted.slice(0, requestedCount);
        } else {
          const remaining = dedupePairs(pairs.filter((p) => !p.id || !targetedIds.has(p.id)));
          selectedPairs = [
            ...targeted,
            ...sample(remaining, requestedCount - targeted.length),
          ];
        }
      } else if (userId && savedListId) {
        // A plain random spread — deliberately no weighting toward past
        // mistakes; only Target My Mistakes does that. Fetched from the
        // server (not sampled here) so the pairs carry their database ids,
        // which quiz attempts are recorded against.
        const result = await apiRequest<{
          pairs: { id: string; source_term: string; target_term: string }[];
        }>(`/lists/${savedListId}/quiz-pairs?count=${requestedCount}`);
        selectedPairs = result.pairs.map((p) => ({
          id: p.id,
          "source word": p.source_term,
          "target word": p.target_term,
        }));
      } else {
        // Unsaved/ad-hoc list — same plain random spread, sampled locally.
        selectedPairs = sample(dedupePairs(pairs), requestedCount);
      }

      const quizPairs = reversed
        ? selectedPairs.map((p) => ({ ...p, "source word": p["target word"], "target word": p["source word"] }))
        : selectedPairs;
      // Saved with an article ("un citoyen") for review, but only the bare
      // word is quizzed — vocab lists only, since for grammar the article is
      // the answer.
      const barePairs =
        listType === "Vocab"
          ? dedupePairs(
              quizPairs.map((p) => ({
                ...p,
                "source word": stripLeadingArticle(p["source word"], [sourceLanguage]),
                "target word": stripLeadingArticle(p["target word"], [targetLanguage]),
              }))
            )
          : quizPairs;
      const chunks = chunk(barePairs, BATCH_SIZE);
      setProgress({ done: 0, total: selectedPairs.length });
      // All batches go out at once — each takes several seconds on the
      // server, so running them one after another made a quiz take
      // (batches x that) to appear. Promise.all keeps the batches in order.
      let doneCount = 0;
      const batches = await Promise.all(
        chunks.map(async (c) => {
          const result = await apiRequest<Question[]>("/generate-questions", {
            method: "POST",
            body: {
              pairs: c,
              source_language: sourceLanguage,
              target_language: targetLanguage,
              batch_size: c.length,
              level: cefrLevel,
              verb_tenses: quizTenses,
              verb_mode: verbMode,
              flip: listType === "Vocab" && flip,
              // Distinguishes "verb-shaped pair, tested as an ordinary word"
              // (a Vocab list) from "verb-shaped pair, conjugate it" (a Verb
              // list) — verb_tenses alone can't tell these apart, since a
              // Vocab list never sends any tenses at all.
              list_type: listType.toLowerCase(),
              // Only Target My Mistakes writes questions around the pattern —
              // ordinary quizzes are a plain random spread.
              focus: mode === "targeted" ? insight?.focus ?? null : null,
            },
          });
          doneCount += result.length;
          setProgress({ done: doneCount, total: selectedPairs.length });
          return result;
        })
      );
      const allQuestions: Question[] = batches.flat();

      // A quiz session only makes sense for a saved list (quiz_sessions.list_id
      // isn't nullable server-side) — building an unsaved, ad-hoc list stays
      // purely ephemeral even while logged in.
      let sessionId: string | null = null;
      if (userId && savedListId) {
        const session = await apiRequest<{ session_id: string }>("/quiz-sessions", {
          method: "POST",
          body: {
            list_id: savedListId,
            questions: allQuestions,
            verb_tenses: quizTenses,
          },
        });
        sessionId = session.session_id;
      }

      startQuiz({ questions: allQuestions, sessionId, sourceLanguage, targetLanguage, listType: listType.toLowerCase() });
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {
        // No-op on platforms/devices without haptic support (e.g. web).
      });
      router.push("/quiz");
    } catch (e) {
      setError(errorText(e, "error_generating_quiz"));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {
        // No-op on platforms/devices without haptic support (e.g. web).
      });
    } finally {
      setIsGenerating(false);
    }
  }

  const generatingBlock = (
    <View style={styles.generating}>
      <Text>
        {progress.total > 0
          ? t("generating_progress", { done: progress.done, total: progress.total })
          : t("generating_quiz")}
      </Text>
      <View style={styles.generatingBar}>
        <ProgressBar progress={progress.total > 0 ? progress.done / progress.total : 0} height={20} />
      </View>
    </View>
  );

  return (
    <TouchableWithoutFeedback onPress={Keyboard.dismiss}>
    <View style={shared.screen}>
      <BackButton href="back" />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={[styles.centeredContent, styles.container]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
      <GenerateTitle busy={isGenerating}>
        {insight?.message ? t("feedback_title") : t("generate_quiz_title")}
      </GenerateTitle>
      <Text style={[styles.centerText, styles.listNameHeading]}>
        {listName ? listName : t("unsaved_list")}
      </Text>

      {pairs.length < 3 ? (
        <Text style={[shared.hint, styles.centerText]}>{t("min_words_warning")}</Text>
      ) : (
        <Text style={[shared.hint, styles.centerText]}>
          {t("words_in_list", { n: pairs.length })}
        </Text>
      )}

      {insightLoading && !insight?.message && <InsightSkeleton />}

      {insight?.message && <InsightCard message={insight.message} examples={insight.examples} />}

      {pairs.length >= 3 && (
        <Animated.View style={styles.optionsRow} layout={LinearTransition}>
          <View style={styles.countField}>
            <Text style={shared.fieldLabel}>{t("how_many_questions")}</Text>
            <TextInput
              style={[shared.input, styles.countInput]}
              value={countText}
              onChangeText={(text) => {
                const n = parseInt(text.replace(/\D/g, ""), 10);
                setCountText(Number.isNaN(n) || n === 0 ? "" : String(Math.min(n, maxQuestions)));
              }}
              keyboardType="number-pad"
            />
          </View>
        </Animated.View>
      )}

      {pairs.length >= 3 && listType === "Verb" && tenseOptions.length > 0 && (
        <Animated.View style={styles.tenseField} layout={LinearTransition}>
          <Text style={shared.fieldLabel}>{t("tenses_label")}</Text>
          <View style={styles.tenseChips}>
            {tenseOptions.map((tense) => {
              const selected = verbTenses.includes(tense.value);
              return (
                <PressButton
                  key={tense.value}
                  onPress={() => toggleTense(tense.value)}
                  style={[styles.tenseChip, selected && styles.tenseChipSelected]}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: selected }}
                >
                  <Text style={[styles.tenseChipText, selected && styles.tenseChipTextSelected]}>
                    {tenseLabel(targetLanguage, tense.value)}
                  </Text>
                </PressButton>
              );
            })}
          </View>
          {canChooseTense && (
            <View style={styles.chooseRow}>
              <View style={styles.chooseText}>
                <Text style={shared.fieldLabel}>{t("verb_choose_label")}</Text>
                <Text style={shared.hint}>{t("verb_choose_hint")}</Text>
              </View>
              <Switch
                value={chooseTense}
                onValueChange={(v) => {
                  Haptics.selectionAsync().catch(() => {});
                  setChooseTense(v);
                }}
              />
            </View>
          )}
        </Animated.View>
      )}

      <Animated.View layout={LinearTransition}>
        <LanguageSummary />
      </Animated.View>
      <Animated.View layout={LinearTransition}>
        <CefrLevelPicker value={cefrLevel} onChange={setCefrLevel} />
      </Animated.View>

      {listType === "Vocab" && (
        <Animated.View style={styles.countRow} layout={LinearTransition}>
          <Text style={shared.fieldLabel}>
            {t("flip_toggle_label", { target: languageName(targetLanguage), source: languageName(sourceLanguage) })}
          </Text>
          <Switch
            value={flip}
            onValueChange={(v) => {
              Haptics.selectionAsync().catch(() => {});
              setFlip(v);
            }}
          />
        </Animated.View>
      )}

      </ScrollView>

      {/* Pinned under the scrolling settings so the main button is on screen the moment the page opens. */}
      {error && <Text style={[shared.errorText, styles.centerText]}>{error}</Text>}

      <Animated.View style={styles.actions} layout={LinearTransition}>
      {isGenerating ? (
        generatingBlock
      ) : insight?.message ? (
        <>
          <GenerateButton
            label={t("target_my_mistakes")}
            disabled={cannotGenerate}
            onPress={() => handleGenerate("targeted")}
          />
          <PressButton
            style={[shared.secondaryButton, cannotGenerate && shared.primaryButtonDisabled]}
            disabled={cannotGenerate}
            onPress={() => handleGenerate("similar")}
          >
            <Text style={shared.secondaryButtonText}>{t("generate_similar_quiz")}</Text>
          </PressButton>
        </>
      ) : (
        <GenerateButton
          label={t("start_quiz_button")}
          disabled={cannotGenerate}
          onPress={() => handleGenerate("similar")}
        />
      )}
      </Animated.View>
    </View>
    </TouchableWithoutFeedback>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  // flexGrow (not flex) so short content stays vertically centered but a
  // taller screen — e.g. with the insight card showing — can scroll.
  centeredContent: {
    flexGrow: 1,
    justifyContent: "center",
    gap: 16,
  },
  container: {
    alignItems: "stretch",
  },
  centerText: {
    textAlign: "center",
  },
  optionsRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  countField: {
    gap: 4,
  },
  tenseField: {
    gap: 8,
  },
  // A tidy two-column grid: equal-width chips, so which tenses share a line
  // doesn't depend on how long each name happens to be.
  tenseChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 6,
  },
  // Raised like the app's other chunky buttons: a thick darker bottom edge and a
  // soft shadow; a selected chip is pressed in (thin edge, no shadow).
  tenseChip: {
    width: "48.5%",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1.5,
    borderBottomWidth: 4,
    borderColor: colors.tertiary,
    borderBottomColor: colors.tertiaryShadow,
    borderRadius: 18,
    backgroundColor: "#FBF7E6",
    paddingTop: 4,
    paddingBottom: 3,
    paddingHorizontal: 8,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  tenseChipSelected: {
    backgroundColor: colors.tertiary,
    borderBottomWidth: 1.5,
    paddingTop: 6.5,
    paddingBottom: 5.5,
    shadowOpacity: 0,
    elevation: 0,
  },
  tenseChipText: {
    fontSize: 15,
    color: colors.text,
    textAlign: "center",
  },
  tenseChipTextSelected: {
    fontWeight: "700",
  },
  chooseRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  chooseText: {
    flex: 1,
    gap: 2,
  },
  countRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  countInput: {
    minHeight: 52,
    width: 64,
    textAlign: "center",
  },
  generating: {
    alignItems: "center",
    gap: 12,
  },
  generatingBar: {
    alignSelf: "stretch",
  },
  actions: {
    gap: 16,
  },
  listNameHeading: {
    fontSize: 26,
    fontWeight: "700",
    color: colors.generateQuiz,
  },
});
