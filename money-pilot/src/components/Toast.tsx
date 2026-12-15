import React, { useEffect, useSyncExternalStore } from "react";
import { Platform, Pressable, StyleSheet, View } from "react-native";
import { FullWindowOverlay } from "react-native-screens";
import { Ionicons } from "@expo/vector-icons";
import Animated, { FadeInUp, FadeOutUp } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTheme } from "../contexts/ThemeContext";
import { shadow } from "../theme/tokens";
import { seeThrough } from "../utils/color";
import { Text } from "./ui/Text";
import { tapFeedback } from "../utils/feedback";

interface ToastOptions {
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  /**
   * What happened, for its icon: done (a tick; the default), removed (a
   * bin), problem (an alert) or offline (kept on the phone for now).
   */
  kind?: "done" | "removed" | "problem" | "offline";
  /** Kept up longer: something to read and perhaps act on. */
  long?: boolean;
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
    }, toast.long ? VISIBLE_MS * 2 : VISIBLE_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;

  const look = {
    done: { icon: "checkmark-circle" as const, tint: colors.success },
    removed: { icon: "trash" as const, tint: colors.textSecondary },
    problem: { icon: "alert-circle" as const, tint: colors.warning },
    offline: { icon: "cloud-offline" as const, tint: colors.info },
  }[toast.kind ?? (toast.actionLabel ? "removed" : "done")];

  const banner = (
    <Animated.View
      key={toast.id}
      // Drops in from the top, under the status bar, and goes back up.
      entering={FadeInUp.duration(220)}
      exiting={FadeOutUp.duration(180)}
      accessibilityLiveRegion="polite"
      style={[
        styles.toast,
        {
          top: insets.top + 8,
          backgroundColor: colors.surfaceSolid,
          borderColor: colors.border,
          ...shadow(colors.shadow).float,
        },
      ]}
    >
      {/* What happened, at a glance. */}
      <View style={[styles.badge, { backgroundColor: seeThrough(look.tint, 0.16) }]}>
        <Ionicons name={look.icon} size={18} color={look.tint} />
      </View>
      <Text style={[styles.message, { color: colors.text }]} numberOfLines={2}>
        {toast.message}
      </Text>
      {!!toast.actionLabel && (
        <Pressable
          hitSlop={10}
          accessibilityRole="button"
          onPress={() => {
            tapFeedback();
            setCurrent(null);
            toast.onAction?.();
          }}
          style={({ pressed }) => [
            styles.action,
            { backgroundColor: seeThrough(colors.primary, 0.14) },
            pressed && { opacity: 0.6 },
          ]}
        >
          <Text style={[styles.actionText, { color: colors.primary }]}>
            {toast.actionLabel}
          </Text>
        </Pressable>
      )}
    </Animated.View>
  );
  // iPhone draws open sheets above the app's own views: in a full-window
  // overlay the banner shows over a sheet too (its empty space lets touches
  // through). Android shows it over sheets as it is.
  return Platform.OS === "ios" ? <FullWindowOverlay>{banner}</FullWindowOverlay> : banner;
};

const styles = StyleSheet.create({
  toast: {
    position: "absolute",
    left: 12,
    right: 12,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    // A rounded card, like the phone's own banners.
    borderRadius: 22,
    borderCurve: "continuous",
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    paddingLeft: 10,
    paddingRight: 12,
    minHeight: 56,
  },
  badge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  message: { flex: 1, fontSize: 15, lineHeight: 20, fontWeight: "600" },
  // Undo: a small capsule button.
  action: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderCurve: "continuous",
  },
  actionText: { fontSize: 15, fontWeight: "700" },
});
