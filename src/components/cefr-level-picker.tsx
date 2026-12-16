import { BlurView } from "expo-blur";
import * as Haptics from "expo-haptics";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";

import { PressButton } from "@/components/press-button";
import { colors } from "@/constants/styles";
import { useI18n } from "@/lib/i18n";
import { CEFR_LEVELS, type CefrLevel } from "@/lib/types";

type CefrLevelPickerProps = {
  value: CefrLevel;
  onChange: (level: CefrLevel) => void;
};

// Keys into the translation tables for each level's plain-language
// summary — just enough for someone to place themselves, not the full
// CEFR framework.
const CEFR_EXPLANATION_KEYS: Record<CefrLevel, string> = {
  A1: "cefr_a1_explanation",
  A2: "cefr_a2_explanation",
  B1: "cefr_b1_explanation",
  B2: "cefr_b2_explanation",
  C1: "cefr_c1_explanation",
  C2: "cefr_c2_explanation",
};

// Level isn't a property of a list (unlike language) — it's a per-quiz
// choice that defaults from Settings but can be overridden for one
// generation, so this is a plain value/onChange component (like Dropdown)
// rather than reading/writing shared list state directly.
export function CefrLevelPicker({ value, onChange }: CefrLevelPickerProps) {
  const { t } = useI18n();
  const [infoOpen, setInfoOpen] = useState(false);
  const { height: windowHeight } = useWindowDimensions();

  return (
    <View>
      <View style={styles.labelRow}>
        <Text style={styles.label}>{t("level_label")}</Text>
        <Pressable onPress={() => setInfoOpen(true)} hitSlop={8}>
          <Text style={styles.infoIcon}>ⓘ</Text>
        </Pressable>
      </View>
      <View style={styles.row}>
        {CEFR_LEVELS.map((level) => {
          const selected = level === value;
          return (
            <PressButton
              key={level}
              style={[styles.pill, selected && styles.pillSelected]}
              onPress={() => {
                // A firmer tap when the level actually changes.
                (selected
                  ? Haptics.selectionAsync()
                  : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)
                ).catch(() => {});
                onChange(level);
              }}
            >
              <Text style={[styles.pillText, selected && styles.pillTextSelected]}>{level}</Text>
            </PressButton>
          );
        })}
      </View>

      <Modal visible={infoOpen} transparent animationType="fade" onRequestClose={() => setInfoOpen(false)}>
        <Pressable style={styles.backdrop} onPress={() => setInfoOpen(false)}>
          {/* Inner Pressable swallows taps so touching the card doesn't close it. */}
          <Pressable onPress={() => {}}>
          <BlurView intensity={60} tint="light" style={[styles.card, { maxHeight: windowHeight * 0.85 }]}>
            <Text style={styles.cardTitle}>{t("cefr_info_alert_title")}</Text>
            <ScrollView style={styles.levelScroll} contentContainerStyle={styles.levelList}>
              {CEFR_LEVELS.map((level) => {
                // Each text is "Name — description"; show the name in bold.
                const [name, ...rest] = t(CEFR_EXPLANATION_KEYS[level]).split(" — ");
                return (
                  <View key={level} style={styles.levelRow}>
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{level}</Text>
                    </View>
                    <View style={styles.levelText}>
                      <Text style={styles.levelName}>{rest.length ? name : level}</Text>
                      {rest.length > 0 && <Text style={styles.levelDescription}>{rest.join(" — ")}</Text>}
                    </View>
                  </View>
                );
              })}
            </ScrollView>
            <PressButton style={styles.doneButton} onPress={() => setInfoOpen(false)}>
              <Text style={styles.doneText}>{t("done_label")}</Text>
            </PressButton>
          </BlurView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: "center",
    padding: 24,
    backgroundColor: "rgba(0,0,0,0.4)",
  },
  card: {
    gap: 14,
    padding: 20,
    borderRadius: 16,
    overflow: "hidden",
    // A cream tint over the blur keeps the dark text readable on any phone.
    backgroundColor: "rgba(245,239,213,0.6)",
  },
  cardTitle: {
    fontSize: 22,
    fontWeight: "800",
    color: colors.text,
    textAlign: "center",
  },
  levelScroll: {
    flexShrink: 1,
  },
  levelList: {
    gap: 14,
  },
  levelRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 12,
  },
  badge: {
    width: 44,
    paddingVertical: 6,
    borderRadius: 10,
    alignItems: "center",
    backgroundColor: colors.accent,
  },
  badgeText: {
    fontSize: 16,
    fontWeight: "800",
    color: colors.text,
  },
  levelText: {
    flex: 1,
    gap: 2,
  },
  levelName: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },
  levelDescription: {
    fontSize: 15,
    lineHeight: 21,
    color: colors.text,
  },
  doneButton: {
    alignSelf: "stretch",
    alignItems: "center",
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: colors.accent,
    borderBottomWidth: 4,
    borderBottomColor: colors.accentShadow,
  },
  doneText: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },
  labelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    marginBottom: 4,
  },
  label: {
    fontSize: 16,
    fontWeight: "700",
    color: colors.text,
  },
  infoIcon: {
    fontSize: 14,
    color: colors.tertiary,
    fontWeight: "700",
  },
  row: {
    flexDirection: "row",
    gap: 6,
  },
  // Raised like the tense chips: thick darker bottom edge and a soft shadow;
  // the selected level is pressed in.
  pill: {
    flex: 1,
    backgroundColor: "#FBF7E6",
    borderWidth: 1.5,
    borderBottomWidth: 4,
    borderColor: colors.accent,
    borderBottomColor: colors.accentShadow,
    borderRadius: 10,
    paddingTop: 6,
    paddingBottom: 5,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 2,
    elevation: 2,
  },
  pillSelected: {
    backgroundColor: colors.accent,
    borderBottomWidth: 1.5,
    paddingTop: 8.5,
    paddingBottom: 7.5,
    shadowOpacity: 0,
    elevation: 0,
  },
  pillText: {
    fontSize: 14,
    fontWeight: "600",
    color: colors.text,
  },
  pillTextSelected: {
    fontWeight: "700",
  },
});
