import { useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown } from "react-native-reanimated";

import { BackButton } from "@/components/back-button";
import { SpeakButton } from "@/components/speak-button";
import { colors, shared } from "@/constants/styles";
import { apiRequest } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { useMode } from "@/lib/mode-context";

type WordPair = { "source word": string; "target word": string };

// The words of one Essentials list, laid out exactly like a list in My Lists
// (see components/pairs-review.tsx) minus the edit and delete controls: one
// big card per word, the 🔊 next to the word.
export default function EssentialsWords() {
  const { category, title } = useLocalSearchParams<{ category: string; title: string }>();
  const { errorText } = useI18n();
  const { mode } = useMode();
  const [pairs, setPairs] = useState<WordPair[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sourceLanguage = mode?.sourceLanguage;
  const targetLanguage = mode?.targetLanguage;
  useEffect(() => {
    if (!category || !sourceLanguage || !targetLanguage) return;
    let cancelled = false;
    const query = `source_language=${encodeURIComponent(sourceLanguage)}&target_language=${encodeURIComponent(targetLanguage)}`;
    apiRequest<{ pairs: WordPair[] }>(`/essentials/${category}?${query}`)
      .then((result) => {
        if (!cancelled) setPairs(result.pairs);
      })
      .catch((e) => {
        if (!cancelled) setError(errorText(e, "error_loading_list"));
      });
    return () => {
      cancelled = true;
    };
  }, [category, sourceLanguage, targetLanguage]);

  return (
    <ScrollView style={shared.screen} contentContainerStyle={styles.content}>
      <BackButton href="back" />
      <Text style={styles.heading}>{title}</Text>
      {error && <Text style={shared.errorText}>{error}</Text>}
      {!pairs && !error && <ActivityIndicator />}
      <View style={styles.list}>
        {pairs?.map((pair, position) => (
          <Animated.View
            key={`${pair["target word"]}|${position}`}
            style={styles.card}
            entering={FadeInDown.delay(Math.min(position, 8) * 35).duration(280)}
          >
            <View style={styles.cardText}>
              <View style={styles.cardTitleRow}>
                <Text style={styles.cardTargetWord}>{pair["target word"]}</Text>
                {targetLanguage && <SpeakButton text={pair["target word"]} language={targetLanguage} />}
              </View>
              <Text style={styles.cardSubtitle}>{pair["source word"]}</Text>
            </View>
          </Animated.View>
        ))}
      </View>
    </ScrollView>
  );
}

// Same values as the cards in pairs-review.tsx, so the two look identical.
const styles = StyleSheet.create({
  content: {
    gap: 12,
    paddingBottom: 32,
  },
  heading: {
    fontSize: 28,
    fontWeight: "800",
    color: colors.generateQuiz,
    textAlign: "center",
  },
  list: {
    gap: 8,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: colors.cardBackground,
    borderRadius: 10,
    borderTopWidth: 3,
    borderTopColor: colors.cardAccent,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  cardText: {
    flex: 1,
    gap: 2,
  },
  cardTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  cardTargetWord: {
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
  },
  cardSubtitle: {
    fontSize: 13,
    color: colors.text,
    opacity: 0.65,
  },
});
