import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from "react-native-reanimated";

import { BackButton } from "@/components/back-button";
import { PressButton } from "@/components/press-button";
import { SpeakButton } from "@/components/speak-button";
import { QuizIcon, ReplayIcon, ShuffleIcon, SkipBackIcon, SkipForwardIcon, SwapIcon } from "@/components/tab-icons";
import { colors, shared } from "@/constants/styles";
import { useI18n } from "@/lib/i18n";
import { quizDirection, useMode } from "@/lib/mode-context";
import { usePairs } from "@/lib/pairs-context";

// Language names can be lower case in some languages (español); the button starts a sentence.
function upperFirst(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function shuffled<T>(items: T[]): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// An icon beside a button's label.
function IconLabel({ icon, children }: { icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <View style={styles.iconLabel}>
      {icon}
      {children}
    </View>
  );
}

function CardFace({ text, language }: { text: string; language: string }) {
  return (
    <>
      <Text style={styles.languageTag}>{language}</Text>
      <Text style={styles.cardText} adjustsFontSizeToFit minimumFontScale={0.35} numberOfLines={3}>
        {text}
      </Text>
    </>
  );
}

// A warm-up before a quiz, not a study product: flip through the list's words,
// then jump into the quiz. Reads the list already held in PairsContext (the
// same words the quiz would use), so it needs no network call of its own and
// records nothing — no "known" marks, no schedule, no effect on the quiz.
export default function Review() {
  const router = useRouter();
  const { t, languageName } = useI18n();
  const { mode } = useMode();
  const { pairs, sourceLanguage, targetLanguage, listType, listName } = usePairs();
  const { reversed } = quizDirection(mode, sourceLanguage, targetLanguage);
  // The word being learned vs. the learner's own language; for a grammar list
  // the "known" side is the label ("subject pronoun, I, 1st person, singular").
  const learnKey = reversed ? "source word" : "target word";
  const knownKey = reversed ? "target word" : "source word";
  const learnLanguage = reversed ? sourceLanguage : targetLanguage;
  const knownLanguage = reversed ? targetLanguage : sourceLanguage;
  const isGrammar = listType === "Grammar";

  const [index, setIndex] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [shuffleOn, setShuffleOn] = useState(false);
  // Grammar cards ask for the word from its label; vocab cards show the word.
  const [meaningFirst, setMeaningFirst] = useState(isGrammar);
  const [order, setOrder] = useState(() => pairs.map((_, i) => i));

  const total = order.length;
  const done = index >= total;
  const pair = done ? null : pairs[order[index]];

  const frontKey = meaningFirst ? knownKey : learnKey;
  const backKey = meaningFirst ? learnKey : knownKey;
  // The side currently facing the learner (the speaker follows it).
  const visibleKey = flipped ? backKey : frontKey;
  const frontLanguage = meaningFirst ? knownLanguage : learnLanguage;
  const backLanguage = meaningFirst ? learnLanguage : knownLanguage;

  // 0 = front showing, 1 = back showing; drives the 3D flip.
  const flip = useSharedValue(0);
  // Springs 0 -> 1 each time a new card comes to the top of the stack.
  const arrive = useSharedValue(1);

  useEffect(() => {
    flip.set(withTiming(flipped ? 1 : 0, { duration: 380 }));
  }, [flipped]);

  useEffect(() => {
    arrive.set(0);
    arrive.set(withSpring(1, { damping: 14, stiffness: 160 }));
  }, [index]);

  const frontFace = useAnimatedStyle(() => ({
    transform: [{ perspective: 1000 }, { rotateY: `${interpolate(flip.get(), [0, 1], [0, 180])}deg` }],
  }));
  const backFace = useAnimatedStyle(() => ({
    transform: [{ perspective: 1000 }, { rotateY: `${interpolate(flip.get(), [0, 1], [180, 360])}deg` }],
  }));
  const topCard = useAnimatedStyle(() => ({
    opacity: interpolate(arrive.get(), [0, 1], [0.4, 1]),
    transform: [
      { translateY: interpolate(arrive.get(), [0, 1], [18, 0]) },
      { scale: interpolate(arrive.get(), [0, 1], [0.95, 1]) },
    ],
  }));

  // Turn a card back to its front at once (no spin) when the card or order changes.
  function resetFlip() {
    flip.set(0);
    setFlipped(false);
  }

  function go(next: number) {
    setIndex(Math.max(0, Math.min(total, next)));
    resetFlip();
  }

  function toggleShuffle() {
    const on = !shuffleOn;
    setShuffleOn(on);
    setOrder(on ? shuffled(pairs.map((_, i) => i)) : pairs.map((_, i) => i));
    setIndex(0);
    resetFlip();
  }

  function toggleDirection() {
    setMeaningFirst((v) => !v);
    resetFlip();
  }

  if (total === 0) {
    return (
      <View style={shared.screen}>
        <BackButton href="back" />
        <Text style={shared.hint}>{t("review_empty")}</Text>
      </View>
    );
  }

  return (
    <View style={shared.screen}>
      <BackButton href="back" />
      <Text style={shared.title}>{t("review_title")}</Text>
      {listName && <Text style={shared.hint}>{listName}</Text>}

      {done ? (
        <View style={styles.doneBox}>
          <Text style={styles.doneText}>{t("review_done", { count: total })}</Text>
          <PressButton
            style={[shared.primaryButton, shared.generateQuizButton]}
            onPress={() => router.push("/generate-quiz")}
          >
            <IconLabel icon={<QuizIcon size={22} color="white" />}>
              <Text style={shared.primaryButtonText}>{t("review_quiz_this_list")}</Text>
            </IconLabel>
          </PressButton>
          <PressButton style={shared.secondaryButton} onPress={() => go(0)}>
            <IconLabel icon={<ReplayIcon size={20} color={colors.text} />}>
              <Text style={shared.secondaryButtonText}>{t("review_again")}</Text>
            </IconLabel>
          </PressButton>
        </View>
      ) : (
        <>
          <Text style={shared.hint}>{t("review_progress", { current: index + 1, total })}</Text>
          <View style={styles.stack}>
            {total - index > 2 && <View style={[styles.card, styles.stackCard, styles.stackFar]} />}
            {total - index > 1 && <View style={[styles.card, styles.stackCard, styles.stackNear]} />}
            <Animated.View style={[styles.topCard, topCard]}>
              <Pressable style={styles.flex} onPress={() => setFlipped((f) => !f)} accessibilityRole="button">
                <Animated.View style={[styles.card, styles.face, frontFace]}>
                  <CardFace text={pair![frontKey]} language={languageName(frontLanguage)} />
                  <Text style={styles.flipHint}>{t("review_tap_to_flip")}</Text>
                </Animated.View>
                <Animated.View style={[styles.card, styles.face, backFace]}>
                  <CardFace text={pair![backKey]} language={languageName(backLanguage)} />
                </Animated.View>
              </Pressable>
            </Animated.View>
            {/* Outside the tappable, spinning card so a tap on the speaker plays
                the word instead of flipping the card or hitting the hidden face. */}
            {visibleKey === learnKey && (
              <View style={styles.speaker}>
                <SpeakButton text={pair![visibleKey]} language={learnLanguage} />
              </View>
            )}
          </View>

          <View style={shared.row}>
            <PressButton
              style={[shared.secondaryButton, styles.flex, index === 0 && shared.primaryButtonDisabled]}
              disabled={index === 0}
              onPress={() => go(index - 1)}
            >
              <IconLabel icon={<SkipBackIcon size={20} color={colors.text} />}>
                <Text style={shared.secondaryButtonText}>{t("review_back")}</Text>
              </IconLabel>
            </PressButton>
            <PressButton style={[shared.secondaryButton, styles.flex]} onPress={() => go(index + 1)}>
              <IconLabel icon={<SkipForwardIcon size={20} color={colors.text} />}>
                <Text style={shared.secondaryButtonText}>
                  {index === total - 1 ? t("review_finish") : t("review_next")}
                </Text>
              </IconLabel>
            </PressButton>
          </View>

          <View style={shared.row}>
            <PressButton
              style={[shared.secondaryButton, styles.flex, shuffleOn && styles.toggleOn]}
              onPress={toggleShuffle}
            >
              <IconLabel icon={<ShuffleIcon size={20} color={colors.text} />}>
                <Text style={shared.secondaryButtonText}>{t("review_shuffle")}</Text>
              </IconLabel>
            </PressButton>
            <PressButton style={[shared.secondaryButton, styles.flex]} onPress={toggleDirection}>
              <IconLabel icon={<SwapIcon size={20} color={colors.text} />}>
                <Text style={shared.secondaryButtonText}>
                  {upperFirst(t("review_language_first", { language: languageName(frontLanguage) }))}
                </Text>
              </IconLabel>
            </PressButton>
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  iconLabel: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },
  flex: {
    flex: 1,
  },
  stack: {
    flex: 1,
    marginBottom: 22,
  },
  topCard: {
    flex: 1,
  },
  card: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 18,
    paddingVertical: 48,
    borderRadius: 16,
    borderTopWidth: 3,
    borderTopColor: colors.cardAccent,
    backgroundColor: colors.cardBackground,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
    elevation: 3,
  },
  // Both faces occupy the same spot; each hides while turned away.
  face: {
    ...StyleSheet.absoluteFill,
    backfaceVisibility: "hidden",
  },
  // The cards waiting underneath: same size, nudged down and slightly narrower.
  stackCard: {
    ...StyleSheet.absoluteFill,
    flex: undefined,
  },
  stackNear: {
    top: 10,
    bottom: -10,
    left: 8,
    right: 8,
    backgroundColor: "#c4dcc4",
  },
  stackFar: {
    top: 20,
    bottom: -20,
    left: 16,
    right: 16,
    backgroundColor: "#b5cfb5",
  },
  cardText: {
    width: "100%",
    fontSize: 64,
    fontWeight: "800",
    textAlign: "center",
    color: colors.text,
  },
  languageTag: {
    position: "absolute",
    top: 16,
    left: 18,
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 1,
    textTransform: "uppercase",
    color: colors.text,
    opacity: 0.55,
  },
  speaker: {
    position: "absolute",
    top: 4,
    right: 6,
    padding: 10,
    zIndex: 10,
    elevation: 10,
  },
  flipHint: {
    position: "absolute",
    bottom: 14,
    fontSize: 13,
    color: colors.text,
    opacity: 0.55,
  },
  toggleOn: {
    backgroundColor: colors.cardAccent,
  },
  doneBox: {
    gap: 14,
    marginTop: 12,
  },
  doneText: {
    fontSize: 20,
    fontWeight: "700",
    textAlign: "center",
    color: colors.text,
  },
});
