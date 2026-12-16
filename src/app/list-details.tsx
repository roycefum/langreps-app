import type React from "react";
import { useEffect, useRef, useState } from "react";
import { Dimensions, Keyboard, Platform, Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import Animated, {
  scrollTo,
  useAnimatedKeyboard,
  useAnimatedReaction,
  useAnimatedRef,
  useAnimatedStyle,
  useScrollOffset,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

import { BackButton } from "@/components/back-button";
import { PairsReview } from "@/components/pairs-review";
import { PressButton } from "@/components/press-button";
import { IconLabel, PlusIcon } from "@/components/tab-icons";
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
  const entryRef = useRef<React.ComponentRef<typeof View>>(null);
  const entryLayout = useRef({ y: 0 });
  const addLayout = useRef({ y: 0, height: 0 });

  // Keyboard scroll, as one motion (iPhone). While the keyboard slides up, the
  // page scrolls by a share of the distance equal to how far the keyboard has
  // come, worked out on the UI thread every frame from the keyboard's own
  // height. So the two move together, at the same speed and on the same curve,
  // and the Add button ends just above the keyboard. Starts on touch-down on
  // the first box, which is before the keyboard begins to open.
  const scrollRef = useAnimatedRef<Animated.ScrollView>();
  const scrollOffset = useScrollOffset(scrollRef);
  const keyboard = useAnimatedKeyboard();
  const active = useSharedValue(0); // 1 while a keyboard scroll is under way
  const alreadyOpen = useSharedValue(0); // 1: keyboard already up, so animate on a timer instead
  const progress = useSharedValue(0); // that timer's 0..1
  const startOffset = useSharedValue(0);
  const addBottomInWindow = useSharedValue(0);
  const finalKeyboardHeight = useSharedValue(336); // a typical iPhone keyboard until it has been seen
  const windowHeight = Dimensions.get("window").height;

  useEffect(() => {
    const remember = (e: { endCoordinates: { height: number } }) => {
      finalKeyboardHeight.value = e.endCoordinates.height;
    };
    const subs = [Keyboard.addListener("keyboardWillShow", remember), Keyboard.addListener("keyboardDidShow", remember)];
    return () => subs.forEach((sub) => sub.remove());
  }, [finalKeyboardHeight]);

  useAnimatedReaction(
    () => {
      if (!active.get()) return -1;
      return alreadyOpen.get() ? progress.get() : Math.min(1, keyboard.height.get() / finalKeyboardHeight.get());
    },
    (share) => {
      if (share < 0) return;
      // How far the page has to move so the Add button ends 24 above the keyboard.
      const distance = Math.max(0, addBottomInWindow.get() + 24 - (windowHeight - finalKeyboardHeight.get()));
      scrollTo(scrollRef, 0, startOffset.get() + distance * share, false);
      if (share >= 1) active.set(0);
    },
  );

  const keyboardSpace = useAnimatedStyle(() => ({ height: keyboard.height.get() }));

  function prepareKeyboardScroll() {
    const entry = entryRef.current;
    if (Platform.OS !== "ios" || !entry || active.get()) return;
    // The boxes and the Add button share a parent, so their layout offsets
    // differ by the same amount on screen.
    entry.measureInWindow((_x, y) => {
      addBottomInWindow.set(y + (addLayout.current.y + addLayout.current.height - entryLayout.current.y));
      startOffset.set(scrollOffset.get());
      if (Keyboard.isVisible()) {
        alreadyOpen.set(1);
        progress.set(0);
        active.set(1);
        progress.set(withTiming(1, { duration: 250 }));
      } else {
        alreadyOpen.set(0);
        active.set(1);
      }
    });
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
    <Animated.ScrollView
      ref={scrollRef}
      style={shared.screen}
      contentContainerStyle={styles.content}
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
            onTouchStart={prepareKeyboardScroll}
            onFocus={prepareKeyboardScroll}
            onBlur={() => active.set(0)}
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
          <IconLabel icon={<PlusIcon size={20} color="white" />}>
            <Text style={[shared.secondaryButtonText, shared.accentButtonText]}>{t("add_to_list")}</Text>
          </IconLabel>
        </PressButton>
      </PairsReview>
      {Platform.OS === "ios" && <Animated.View style={keyboardSpace} />}
    </Animated.ScrollView>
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
