import React, { useEffect, useSyncExternalStore } from "react";
import { Pressable, StyleSheet } from "react-native";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../contexts/ThemeContext";
import { Text } from "./ui/Text";
import { tapFeedback } from "../utils/feedback";

interface ToastOptions {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

type ToastState = (ToastOptions & { id: number }) | null;

const VISIBLE_MS = 4500;

let current: ToastState = null;
let nextId = 1;
const listeners = new Set<() => void>();

const setCurrent = (state: ToastState) => {
  current = state;
  listeners.forEach((listener) => listener());
};

/**
 * Shows a short message at the top of the screen, optionally with one
 * action (Undo). Every message and Undo in the app is this one banner, so
 * they all look the same.
 */
export const showToast = (options: ToastOptions) =>
  setCurrent({ ...options, id: nextId++ });

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Mounted once, above the navigator. */
export const ToastHost: React.FC = () => {
  const toast = useSyncExternalStore(subscribe, () => current);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => {
      if (current?.id === toast.id) setCurrent(null);
    }, VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;

  return (
    <Animated.View
      key={toast.id}
      // Drops in from the top, under the status bar, and goes back up.
      entering={FadeInUp.duration(200)}
      exiting={FadeOutUp.duration(180)}
      accessibilityLiveRegion="polite"
      style={[
        styles.toast,
        { top: insets.top + 8, backgroundColor: colors.text },
      ]}
    >
      <Text
        style={[styles.message, { color: colors.backdrop }]}
        numberOfLines={2}
      >
        {toast.message}
      </Text>
      {!!toast.actionLabel && (
        <Pressable
          hitSlop={12}
          accessibilityRole="button"
          onPress={() => {
            tapFeedback();
            setCurrent(null);
            toast.onAction?.();
          }}
        >
          <Text style={[styles.action, { color: colors.backdrop }]}>
            {toast.actionLabel}
          </Text>
        </Pressable>
      )}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  toast: {
    position: "absolute",
    left: 16,
    right: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    // A capsule, like the app's other controls.
    borderRadius: 999,
    borderCurve: "continuous",
    paddingVertical: 14,
    paddingHorizontal: 20,
    shadowColor: "#000",
    shadowOpacity: 0.18,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 6,
  },
  message: { flex: 1, fontSize: 15, fontWeight: "500" },
  action: { fontSize: 15, fontWeight: "700", textDecorationLine: "underline" },
});
