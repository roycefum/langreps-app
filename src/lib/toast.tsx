import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { StyleSheet, Text } from "react-native";
import Animated, { FadeIn, FadeOut } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { colors } from "@/constants/styles";

const TOAST_MS = 3200;

type ToastState = { showToast: (text: string) => void };

const ToastContext = createContext<ToastState | null>(null);

// A short message that floats above the bottom of whatever screen is showing,
// then fades. It lives at the root, so it survives the screen that asked for
// it closing (e.g. "Quiz saved" shown as the quiz screen navigates home).
export function ToastProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<{ id: number; text: string } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((text: string) => {
    if (timer.current) clearTimeout(timer.current);
    setMessage({ id: Date.now(), text });
    timer.current = setTimeout(() => setMessage(null), TOAST_MS);
  }, []);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    []
  );

  const value = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {message && (
        <Animated.View
          key={message.id}
          entering={FadeIn.duration(180)}
          exiting={FadeOut.duration(220)}
          pointerEvents="none"
          style={[styles.toast, { bottom: Math.max(insets.bottom, 12) + 24 }]}
          accessibilityLiveRegion="polite"
        >
          <Text style={styles.text}>{message.text}</Text>
        </Animated.View>
      )}
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within a ToastProvider");
  return ctx;
}

const styles = StyleSheet.create({
  toast: {
    position: "absolute",
    left: 24,
    right: 24,
    alignSelf: "center",
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: colors.text,
  },
  text: {
    color: colors.background,
    fontSize: 15,
    fontWeight: "600",
    textAlign: "center",
  },
});
