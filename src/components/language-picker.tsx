import { StyleSheet, Text, View } from "react-native";

import { Dropdown } from "@/components/dropdown";
import { colors, shared } from "@/constants/styles";
import { useI18n } from "@/lib/i18n";
import { usePairs } from "@/lib/pairs-context";
import { LANGUAGES } from "@/lib/types";

// Editable version — shown on each builder screen (add/paste/file/photo),
// where the language pair for the list being built is chosen. Language
// names are shown in the UI language.
export function LanguagePicker() {
  const { t, languageName } = useI18n();
  const { sourceLanguage, targetLanguage, setSourceLanguage, setTargetLanguage } = usePairs();

  return (
    <View style={styles.container}>
      <View style={styles.field}>
        <Text style={shared.hint}>{t("from_label")}</Text>
        <Dropdown value={sourceLanguage} onChange={setSourceLanguage} options={LANGUAGES} getLabel={languageName} />
      </View>
      <View style={styles.field}>
        <Text style={shared.hint}>{t("to_label")}</Text>
        <Dropdown value={targetLanguage} onChange={setTargetLanguage} options={LANGUAGES} getLabel={languageName} />
      </View>
    </View>
  );
}

// Read-only reminder — shown on Generate Quiz, confirming what will
// actually be sent to the API without inviting an edit there (language is
// set on the builder screens, where the list is made). Level isn't shown
// here since it's not a list property — Generate Quiz has its own editable
// CefrLevelPicker instead.
export function LanguageSummary() {
  const { languageName } = useI18n();
  const { sourceLanguage, targetLanguage } = usePairs();
  return (
    <Text style={styles.summary}>
      {languageName(sourceLanguage)} → {languageName(targetLanguage)}
    </Text>
  );
}

const styles = StyleSheet.create({
  summary: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.text,
    textAlign: "center",
  },
  container: {
    flexDirection: "row",
    gap: 8,
  },
  field: {
    flex: 1,
    gap: 4,
  },
});
