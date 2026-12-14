import { useState } from "react";
import { StyleSheet, Text } from "react-native";

import { PressButton } from "@/components/press-button";
import { colors } from "@/constants/styles";
import { useI18n } from "@/lib/i18n";
import { speakWord } from "@/lib/pronunciation";
import { useToast } from "@/lib/toast";

type SpeakButtonProps = {
  text: string;
  language: string;
};

// Small icon button that plays a word's pronunciation (see lib/pronunciation.ts:
// a downloaded neural-voice clip, else a real device voice for that language).
// Safe to drop next to any word anywhere in the app. While a clip is being
// fetched it shows "…"; if there is no audio it says so rather than playing
// a wrong accent.
export function SpeakButton({ text, language }: SpeakButtonProps) {
  const { t } = useI18n();
  const { showToast } = useToast();
  const [loading, setLoading] = useState(false);

  async function onPress() {
    setLoading(true);
    try {
      const result = await speakWord(text, language);
      if (result === "unavailable") showToast(t("tts_unavailable_toast"));
      else if (result === "busy") showToast(t("tts_busy_toast"));
      else if (result === "limit") showToast(t("tts_limit_toast"));
    } finally {
      setLoading(false);
    }
  }

  return (
    <PressButton onPress={onPress} hitSlop={8} style={styles.button}>
      <Text style={styles.icon}>{loading ? "…" : "🔊"}</Text>
    </PressButton>
  );
}

const styles = StyleSheet.create({
  button: {
    paddingHorizontal: 4,
  },
  icon: {
    fontSize: 15,
    color: colors.tertiary,
  },
});
