import type React from "react";
import { useEffect, useRef, useState } from "react";
import { Dimensions, Keyboard, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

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
  const entryRef = useRef<React.ComponentRef<typeof View>>(null);

  // When a word box gets focus, scroll so the Add button ends just above the
  // keyboard, with both boxes (and any suggestion chip) above it. iOS alone
  // only scrolls far enough to show the focused box. Runs once the keyboard
  // has had time to open, so its height is known.
  const entryLayout = useRef({ y: 0 });
  const addLayout = useRef({ y: 0, height: 0 });

  function scrollAddButtonAboveKeyboard(keyboardHeight: number) {
    const scroll = scrollRef.current;
    const inner = scroll?.getInnerViewRef();
    const entry = entryRef.current;
    if (!scroll || !inner || !entry) return;
    const keyboardTop = Dimensions.get("window").height - keyboardHeight;
    entry.measureLayout(
      inner,
      (_x, entryY) => {
        // The boxes and the Add button share a parent, so their layout offsets
        // differ by the same amount in the scroll content.
        const addBottom = entryY + (addLayout.current.y + addLayout.current.height - entryLayout.current.y);
        scroll.measureInWindow((_sx, scrollY) => {
          const visibleHeight = keyboardTop - scrollY;
          scroll.scrollTo({ y: Math.max(0, addBottom + 24 - visibleHeight), animated: true });
        });
      },
      () => {},
    );
  }

  // Focus on the first box: if the keyboard is already up, scroll now;
  // otherwise wait for it to finish opening so its height is known.
  function handleFirstBoxFocus() {
    if (Keyboard.isVisible()) {
      setTimeout(() => scrollAddButtonAboveKeyboard(Keyboard.metrics()?.height ?? 0), 50);
      return;
    }
    const sub = Keyboard.addListener("keyboardDidShow", (e) => {
      sub.remove();
      scrollAddButtonAboveKeyboard(e.endCoordinates.height);
    });
    setTimeout(() => sub.remove(), 2000); // no keyboard (e.g. hardware keyboard): stop waiting
  }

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
    // The keyboard used to cover the word boxes: on iOS the scroll view now
    // makes room for it and scrolls the focused box into view, and taps on the
    // Add button still register while the keyboard is up.
    <ScrollView
      ref={scrollRef}
      style={shared.screen}
      contentContainerStyle={styles.content}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="interactive"
    >
      <BackButton href="/" confirmLeave={() => hasUnsavedChanges || (!savedListId && pairs.length >= 3)} />
      <Text style={shared.title}>{t("list_details_title")}</Text>

      <PairsReview source="manual">
        <View
          ref={entryRef}
          style={styles.wordEntry}
          onLayout={(e) => {
            entryLayout.current = { y: e.nativeEvent.layout.y };
          }}
        >
          <TextInput
            ref={sourceInputRef}
            style={[shared.input, shared.wordInput]}
            placeholder={t("source_word_placeholder_dynamic", { language: languageName(sourceLanguage, true) })}
            placeholderTextColor={colors.placeholder}
            value={sourceWord}
            onChangeText={(text) => handleTyping("source", text)}
            onFocus={handleFirstBoxFocus}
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

        <PressButton
          style={[shared.secondaryButton, shared.addActionButton]}
          onPress={handleAdd}
          onLayout={(e) => {
            addLayout.current = { y: e.nativeEvent.layout.y, height: e.nativeEvent.layout.height };
          }}
        >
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
    borderWidth: 2.5,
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
