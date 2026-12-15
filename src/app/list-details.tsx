import type React from "react";
import { useEffect, useRef, useState } from "react";
import { Keyboard, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { BackButton } from "@/components/back-button";
import { PairsReview } from "@/components/pairs-review";
import { PressButton } from "@/components/press-button";
import { colors, shared } from "@/constants/styles";
import { apiRequest } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { useI18n } from "@/lib/i18n";
import { usePairs } from "@/lib/pairs-context";

export default function ListDetails() {
  const { t, languageName } = useI18n();
  const { pairs, addPair, savedListId, sourceLanguage, targetLanguage, hasUnsavedChanges } = usePairs();
  const [sourceWord, setSourceWord] = useState("");
  const [targetWord, setTargetWord] = useState("");
  const sourceInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);

  // The word boxes and Add button sit at the bottom of the screen, so when the
  // keyboard opens, make room for it (iOS; Android resizes the window itself)
  // and scroll to the end so both boxes and the Add button stay visible.
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", (e) => {
      if (Platform.OS === "ios") setKeyboardHeight(e.endCoordinates.height);
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 50);
    });
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () =>
      setKeyboardHeight(0),
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  // A suggested translation for the box the user is NOT typing in. It only
  // comes from the user's own typing (setting a box from the chip does not
  // call onChangeText), only appears while the other box is empty, and any
  // failure just means no chip: it never gets in the way of adding a word.
  const { userId } = useAuth();
  const [suggestion, setSuggestion] = useState<{ box: "source" | "target"; text: string } | null>(null);
  const lookupId = useRef(0);
  const debounce = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (debounce.current) clearTimeout(debounce.current);
  }, []);

  function clearSuggestion() {
    lookupId.current += 1; // drops any lookup still in flight
    if (debounce.current) clearTimeout(debounce.current);
    setSuggestion(null);
  }

  // `typed` is the box being typed in; the suggestion is for the other one.
  function handleTyping(typed: "source" | "target", text: string) {
    if (typed === "source") setSourceWord(text);
    else setTargetWord(text);
    clearSuggestion();

    const otherWord = typed === "source" ? targetWord : sourceWord;
    const word = text.trim();
    if (!userId || !word || word.length > 60 || otherWord.trim()) return;

    const id = lookupId.current;
    debounce.current = setTimeout(async () => {
      try {
        const result = await apiRequest<{ translation: string }>("/translate-word", {
          method: "POST",
          body: {
            word,
            source_language: typed === "source" ? sourceLanguage : targetLanguage,
            target_language: typed === "source" ? targetLanguage : sourceLanguage,
          },
        });
        const translation = result.translation?.trim();
        if (translation && id === lookupId.current) {
          setSuggestion({ box: typed === "source" ? "target" : "source", text: translation });
        }
      } catch {
        // Optional help; stay quiet.
      }
    }, 300);
  }

  function applySuggestion() {
    if (!suggestion) return;
    if (suggestion.box === "source") setSourceWord(suggestion.text);
    else setTargetWord(suggestion.text);
    clearSuggestion();
  }

  const chip = (box: "source" | "target") =>
    suggestion?.box === box ? (
      <Pressable
        style={styles.chip}
        onPress={applySuggestion}
        accessibilityRole="button"
        accessibilityLabel={t("use_suggestion_label", { word: suggestion.text })}
      >
        <Text style={styles.chipText}>{suggestion.text}</Text>
      </Pressable>
    ) : null;

  function handleAdd() {
    if (!sourceWord.trim() || !targetWord.trim()) return;
    addPair(sourceWord.trim(), targetWord.trim());
    setSourceWord("");
    setTargetWord("");
    clearSuggestion();
    // Back to the first box, ready for the next word.
    sourceInputRef.current?.focus();
  }

  return (
    // The keyboard used to cover the second word box: see the keyboard
    // listeners above. Taps on the Add button still register while it is up.
    <ScrollView
      ref={scrollRef}
      style={shared.screen}
      contentContainerStyle={[styles.content, keyboardHeight > 0 && { paddingBottom: keyboardHeight + 16 }]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
    >
      <BackButton href="/" confirmLeave={() => hasUnsavedChanges || (!savedListId && pairs.length >= 3)} />
      <Text style={shared.title}>{t("list_details_title")}</Text>

      <PairsReview source="manual">
        <View style={styles.wordEntry}>
          <TextInput
            ref={sourceInputRef}
            style={[shared.input, shared.wordInput]}
            placeholder={t("source_word_placeholder_dynamic", { language: languageName(sourceLanguage, true) })}
            placeholderTextColor={colors.placeholder}
            value={sourceWord}
            onChangeText={(text) => handleTyping("source", text)}
          />
          {chip("source")}
          <TextInput
            style={[shared.input, shared.wordInput]}
            placeholder={t("target_word_placeholder_dynamic", { language: languageName(targetLanguage, true) })}
            placeholderTextColor={colors.placeholder}
            value={targetWord}
            onChangeText={(text) => handleTyping("target", text)}
          />
          {chip("target")}
        </View>

        <PressButton style={[shared.secondaryButton, shared.addActionButton]} onPress={handleAdd}>
          <Text style={[shared.secondaryButtonText, shared.accentButtonText]}>{t("add_to_list")}</Text>
        </PressButton>
      </PairsReview>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  // One word box per line, full width, so the words get the room and the type
  // size instead of sharing a row.
  wordEntry: {
    gap: 12,
  },
  // Tappable suggestion under the box it would fill.
  chip: {
    alignSelf: "flex-start",
    borderWidth: 1.5,
    borderColor: colors.accent,
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 16,
  },
  chipText: {
    fontSize: 18,
    color: colors.accent,
  },
  content: {
    gap: 16,
    paddingBottom: 32,
  },
});
