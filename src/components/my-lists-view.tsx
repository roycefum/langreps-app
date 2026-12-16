import { useFocusEffect, useRouter } from "expo-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import Animated, { FadeInDown, LinearTransition, SlideOutLeft } from "react-native-reanimated";

import { ClockHistoryIcon } from "@/components/clock-history-icon";
import { PressButton } from "@/components/press-button";
import { CardsIcon, EyeIcon } from "@/components/tab-icons";
import { TrashIcon } from "@/components/trash-icon";
import { colors, shared } from "@/constants/styles";
import { apiRequest } from "@/lib/api";
import { useI18n } from "@/lib/i18n";
import { inMode, useMode } from "@/lib/mode-context";
import { usePairs, type SavedList } from "@/lib/pairs-context";
import { useStartNewList } from "@/lib/use-new-list";

type ListSummary = {
  id: string;
  name: string;
  source_language: string;
  target_language: string;
  created_at: string;
  last_modified: string;
  source: string;
};

type SortBy = "name" | "date";

const browseEssentialsButtonStyle = [
  shared.primaryButton,
  shared.generateQuizButton,
  { marginTop: 4, alignSelf: "stretch" as const },
];

// The "My Lists" tab of the Lists screen (see app/lists.tsx) — the learner's
// saved lists. onBrowseEssentials switches to the other tab from the empty state.
export function MyListsView({ onBrowseEssentials }: { onBrowseEssentials: () => void }) {
  const router = useRouter();
  const { t, errorText, languageName } = useI18n();
  const { loadList } = usePairs();
  const startNewList = useStartNewList();
  const { mode } = useMode();
  const [lists, setLists] = useState<ListSummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<SortBy>("date");
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [isBulkDeleting, setIsBulkDeleting] = useState(false);

  const sortedLists = useMemo(() => {
    const copy = [...lists];
    if (sortBy === "name") {
      copy.sort((a, b) => a.name.localeCompare(b.name));
    } else {
      // Most recently uploaded/updated first.
      copy.sort(
        (a, b) => new Date(b.last_modified).getTime() - new Date(a.last_modified).getTime()
      );
    }
    return copy;
  }, [lists, sortBy]);

  const load = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const listsResult = await apiRequest<{ lists: ListSummary[] }>("/lists");
      // Built-in (Essentials) lists live in the Essentials tab, not here.
      setLists(listsResult.lists.filter((l) => l.source !== "sample" && inMode(mode, l)));
    } catch (e) {
      setError(errorText(e, "error_loading_lists"));
    } finally {
      setIsLoading(false);
    }
  }, [mode]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load])
  );

  // Guards against a double-tap firing the open/delete request twice before
  // the first one resolves (e.g. navigation away is slightly delayed).
  const isBusyRef = useRef(false);

  // Lands on List Details with the list preloaded — that screen already
  // supports updating an existing list in place (save_list treats a
  // repeated name as "update this list"), and PairsReview's own Generate
  // Quiz button is right there once you've seen the list. Previously this
  // tap went straight to Generate Quiz, with viewing/editing the list only
  // reachable via a separate "Edit" link — combined here since seeing the
  // list you tapped is the more natural default action.
  async function openList(listId: string, destination: "/list-details" | "/review" = "/list-details") {
    if (isBusyRef.current) return;
    isBusyRef.current = true;
    try {
      const list = await apiRequest<SavedList>(`/lists/${listId}`);
      loadList(list);
      router.push(destination);
      // Deliberately NOT reset immediately here — router.push() returns
      // before the screen actually finishes transitioning away (expo-router
      // keeps this screen mounted underneath), so an impatient second tap
      // right after the first resolves could push the same list onto the
      // stack twice. Give the transition a moment to actually happen
      // instead of leaving this screen permanently locked once the user
      // comes back to it.
      setTimeout(() => {
        isBusyRef.current = false;
      }, 600);
    } catch (e) {
      setError(errorText(e, "error_loading_list"));
      isBusyRef.current = false;
    }
  }

  function confirmDelete(list: ListSummary) {
    Alert.alert(t("delete_list_alert_title"), t("delete_list_confirm", { name: list.name }), [
      { text: t("cancel"), style: "cancel" },
      {
        text: t("delete"),
        style: "destructive",
        onPress: async () => {
          if (isBusyRef.current) return;
          isBusyRef.current = true;
          try {
            await apiRequest(`/lists/${list.id}`, { method: "DELETE" });
            load();
          } catch (e) {
            setError(errorText(e, "error_deleting_list"));
          } finally {
            isBusyRef.current = false;
          }
        },
      },
    ]);
  }

  function toggleSelectMode() {
    setSelectMode((v) => !v);
    setSelectedIds(new Set());
  }

  function toggleSelected(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function toggleSelectAll() {
    setSelectedIds((prev) =>
      prev.size === lists.length ? new Set() : new Set(lists.map((l) => l.id))
    );
  }

  function confirmBulkDelete() {
    const count = selectedIds.size;
    if (count === 0) return;
    Alert.alert(
      t("bulk_delete_lists_alert_title"),
      t("bulk_delete_lists_alert_message_template", { count }),
      [
        { text: t("cancel"), style: "cancel" },
        {
          text: t("delete"),
          style: "destructive",
          onPress: async () => {
            setIsBulkDeleting(true);
            setError(null);
            try {
              await Promise.all(
                Array.from(selectedIds).map((id) =>
                  apiRequest(`/lists/${id}`, { method: "DELETE" })
                )
              );
              setSelectMode(false);
              setSelectedIds(new Set());
              await load();
            } catch (e) {
              setError(
                errorText(e, "error_deleting_lists_bulk")
              );
              await load();
            } finally {
              setIsBulkDeleting(false);
            }
          },
        },
      ]
    );
  }

  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      {error && <Text style={shared.errorText}>{error}</Text>}
      {isLoading && <Text style={shared.hint}>{t("loading_ellipsis")}</Text>}

      {!isLoading && (
        <View style={styles.section}>
          <PressButton style={shared.primaryButton} onPress={startNewList}>
            <Text style={shared.primaryButtonText}>
              <Text style={styles.plusSign}>+  </Text>
              {t("add_words_manually")}
            </Text>
          </PressButton>

          {lists.length > 0 && selectMode && (
            <View style={styles.sectionHeaderRow}>
              <View style={styles.headerActions}>
                <Pressable style={styles.tapTarget} onPress={toggleSelectAll}>
                  <Text style={styles.headerActionText}>
                    {selectedIds.size === lists.length ? t("deselect_all_label") : t("select_all_label")}
                  </Text>
                </Pressable>
                <Pressable
                  style={styles.tapTarget}
                  disabled={selectedIds.size === 0 || isBulkDeleting}
                  onPress={confirmBulkDelete}
                >
                  <Text
                    style={[
                      styles.headerActionText,
                      styles.headerDeleteText,
                      selectedIds.size === 0 && styles.disabled,
                    ]}
                  >
                    {isBulkDeleting ? t("bulk_deleting") : t("bulk_delete_selected_template", { count: selectedIds.size })}
                  </Text>
                </Pressable>
                <Pressable style={styles.tapTarget} onPress={toggleSelectMode}>
                  <Text style={styles.headerActionText}>{t("done_label")}</Text>
                </Pressable>
              </View>
            </View>
          )}

          {lists.length > 0 && (
            <View style={styles.sortRow}>
              <Text style={shared.hint}>{t("sort_by_label")}</Text>
              <Pressable style={styles.tapTarget} onPress={() => setSortBy("date")}>
                <Text style={[styles.sortOption, sortBy === "date" && styles.sortOptionActive]}>
                  {t("sort_by_date")}
                </Text>
              </Pressable>
              <Pressable style={styles.tapTarget} onPress={() => setSortBy("name")}>
                <Text style={[styles.sortOption, sortBy === "name" && styles.sortOptionActive]}>
                  {t("sort_by_name")}
                </Text>
              </Pressable>
              {!selectMode && (
                <Pressable style={[styles.tapTarget, styles.selectButton]} onPress={toggleSelectMode}>
                  <Text style={styles.headerActionText}>{t("select_label")}</Text>
                </Pressable>
              )}
            </View>
          )}

          {lists.length === 0 ? (
            <View style={styles.emptyState}>
              <Text style={shared.hint}>{t("no_saved_lists")}</Text>
              <PressButton style={browseEssentialsButtonStyle} onPress={onBrowseEssentials}>
                <Text style={shared.primaryButtonText}>{t("browse_essentials_button")}</Text>
              </PressButton>
            </View>
          ) : (
            sortedLists.map((list, index) => (
              <Animated.View
                key={list.id}
                style={styles.row}
                entering={FadeInDown.delay(Math.min(index, 8) * 45).duration(300)}
                exiting={SlideOutLeft.duration(250)}
                layout={LinearTransition}
              >
                <Pressable
                  style={styles.rowMain}
                  onPress={() => (selectMode ? toggleSelected(list.id) : openList(list.id))}
                >
                  <View style={styles.rowTitleRow}>
                    <Text style={styles.rowTitle}>{list.name}</Text>
                    <Text style={styles.languagePair}>
                      {languageName(list.source_language)} → {languageName(list.target_language)}
                    </Text>
                    {selectMode && (
                      <Pressable style={styles.checkbox} onPress={() => toggleSelected(list.id)} hitSlop={8}>
                        <Text style={styles.checkboxMark}>{selectedIds.has(list.id) ? "☑" : "☐"}</Text>
                      </Pressable>
                    )}
                  </View>
                  <Text style={shared.hint}>
                    {t("last_uploaded_template", { date: new Date(list.last_modified).toLocaleDateString() })}
                  </Text>
                </Pressable>
                {!selectMode && (
                  <View style={styles.rowActions}>
                    <View style={styles.rowButtons}>
                      <PressButton
                        style={[shared.secondaryButton, styles.sizedButton, styles.viewButton]}
                        onPress={() => openList(list.id)}
                      >
                        <View style={styles.buttonContent}>
                          <EyeIcon size={16} color="white" />
                          <Text style={[shared.secondaryButtonText, shared.accentButtonText, styles.buttonLabel]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                            {t("essentials_view_words")}
                          </Text>
                        </View>
                      </PressButton>
                      <PressButton
                        style={[shared.secondaryButton, shared.myListsButton, styles.sizedButton]}
                        onPress={() => openList(list.id, "/review")}
                      >
                        <View style={styles.buttonContent}>
                          <CardsIcon size={16} color="white" />
                          <Text style={[shared.secondaryButtonText, shared.accentButtonText, styles.buttonLabel]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>
                            {t("review_link")}
                          </Text>
                        </View>
                      </PressButton>
                    </View>
                    <View style={styles.rowIcons}>
                      <Pressable
                        style={styles.linkTarget}
                        onPress={() =>
                          router.push({ pathname: "/list-history", params: { listId: list.id, listName: list.name } })
                        }
                        accessibilityRole="button"
                        accessibilityLabel={t("progress_link")}
                      >
                        <ClockHistoryIcon />
                      </Pressable>
                      <Pressable
                        style={styles.trashTarget}
                        onPress={() => confirmDelete(list)}
                        accessibilityRole="button"
                        accessibilityLabel={t("delete")}
                      >
                        <TrashIcon />
                      </Pressable>
                    </View>
                  </View>
                )}
              </Animated.View>
            ))
          )}
        </View>
      )}

    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: {
    flex: 1,
  },
  plusSign: {
    fontSize: 22,
    fontWeight: "800",
  },
  content: {
    gap: 16,
    paddingBottom: 32,
  },
  section: {
    gap: 8,
  },
  sectionHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  emptyState: {
    gap: 10,
  },
  // Everything tappable in the header, sort and row controls is at least 44pt
  // tall (Apple's minimum for a finger) rather than just as big as its text.
  tapTarget: {
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  sortRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  selectButton: {
    marginLeft: "auto",
  },
  headerActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  headerActionText: {
    color: colors.tertiary,
    fontWeight: "600",
    fontSize: 16,
  },
  headerDeleteText: {
    color: colors.error,
  },
  disabled: {
    opacity: 0.4,
  },
  checkbox: {
    paddingLeft: 6,
  },
  checkboxMark: {
    fontSize: 30,
  },
  sortOption: {
    fontSize: 16,
    opacity: 0.5,
    fontWeight: "600",
  },
  sortOptionActive: {
    opacity: 1,
    color: colors.primary,
  },
  // A card like the Essentials ones: details on top, a row of big buttons below.
  row: {
    gap: 6,
    backgroundColor: colors.cardBackground,
    borderRadius: 8,
    borderTopWidth: 3,
    borderTopColor: colors.cardAccent,
    paddingVertical: 14,
    paddingHorizontal: 14,
  },
  rowMain: {
    gap: 2,
  },
  // Same shape as an Essentials card's title row: name left, small caps tag right.
  rowTitleRow: {
    flexDirection: "row",
    alignItems: "baseline",
    justifyContent: "space-between",
    gap: 8,
  },
  languagePair: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.5,
    textTransform: "uppercase",
    color: colors.tertiary,
  },
  rowActions: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    marginTop: 4,
    gap: 4,
  },
  linkTarget: {
    minHeight: 44,
    minWidth: 44,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 6,
  },
  // Flashcards and View sit together on the left; the two icons stay at the right.
  rowButtons: {
    flexDirection: "row",
    alignItems: "center",
    flexShrink: 1,
    gap: 8,
  },
  rowIcons: {
    flexDirection: "row",
    alignItems: "center",
    marginLeft: "auto",
  },
  // Review and View match the Essentials card buttons.
  sizedButton: {
    flexShrink: 1,
    minWidth: 72,
    height: 48,
    paddingVertical: 0,
    paddingHorizontal: 10,
  },
  // Icon then label, centred in the button; the label shrinks before the icon does.
  buttonContent: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
  },
  buttonLabel: {
    flexShrink: 1,
  },
  viewButton: {
    backgroundColor: colors.generateQuiz,
    borderBottomColor: colors.generateQuizShadow,
  },
  rowTitle: {
    flexShrink: 1,
    fontSize: 18,
    fontWeight: "700",
    color: colors.text,
  },
  // Beside the list-level buttons (not the Quiz History link) so it reads as "delete this list".
  trashTarget: {
    minHeight: 44,
    minWidth: 36,
    alignItems: "center",
    justifyContent: "center",
  },
});
