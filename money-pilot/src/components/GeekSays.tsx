import React, { useEffect, useMemo, useState } from "react";
import { Pressable, StyleProp, StyleSheet, View, ViewStyle } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { hideGeekTip, useGeekTip } from "../hooks/useGeekTips";
import { tapFeedback } from "../utils/feedback";
import { Text } from "./ui/Text";
import { DayMood, GEEK_HEIGHT, HAT_ROOM, Mood } from "./DayMood";
import { useTheme, ThemeColors } from "../contexts/ThemeContext";

// How quickly the words come: a word at a time, or a character at a time
// in languages written without spaces.
const WORD_MS = 55;
const CHAR_MS = 28;

/**
 * The Budget Geek (the app icon's glasses) saying something, in a speech
 * bubble under him. The words come out a few at a time, as if he were
 * thinking them up; tapping the bubble shows the rest at once. Screen
 * readers and reduced motion get the whole line straight away.
 *
 * A tip (given a `tip` name) has a small × that closes it for good, until
 * "Show the Geek's tips again" in Settings; closed, nothing is drawn, not
 * even its `style`'s space. Without one (the steps of getting started,
 * where he gives the instructions) he cannot be closed.
 */
export const GeekSays: React.FC<{
  text: string;
  mood?: Mood;
  tip?: string;
  style?: StyleProp<ViewStyle>;
}> = ({ text, mood = "rich", tip, style }) => {
  const shownTip = useGeekTip(tip);
  if (!shownTip) return null;
  return <Speech text={text} mood={mood} tip={tip} style={style} />;
};

const Speech: React.FC<{
  text: string;
  mood: Mood;
  tip?: string;
  style?: StyleProp<ViewStyle>;
}> = ({ text, mood, tip, style }) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const reduceMotion = useReducedMotion();

  // Words with the space after each, or single characters.
  const pieces = useMemo(
    () => (/\s/.test(text) ? text.match(/\S+\s*/g) ?? [text] : Array.from(text)),
    [text]
  );
  const [shown, setShown] = useState(reduceMotion ? pieces.length : 0);

  useEffect(() => {
    if (reduceMotion) {
      setShown(pieces.length);
      return;
    }
    setShown(0);
    const step = /\s/.test(text) ? WORD_MS : CHAR_MS;
    const timer = setInterval(() => {
      setShown((count) => {
        if (count >= pieces.length) {
          clearInterval(timer);
          return count;
        }
        return count + 1;
      });
    }, step);
    return () => clearInterval(timer);
  }, [text, pieces, reduceMotion]);

  const typing = shown < pieces.length;

  return (
    <View style={[styles.wrap, style]}>
      <DayMood mood={mood} />
      <Pressable
        onPress={() => setShown(pieces.length)}
        accessible
        accessibilityLabel={text}
        style={[styles.bubble, tip ? styles.closable : null]}
      >
        <Text style={styles.text}>
          {pieces.slice(0, shown).join("")}
          {typing && <Text style={styles.caret}>▍</Text>}
          {/* The rest, invisible: the bubble is its full size from the start. */}
          <Text style={styles.hidden}>{pieces.slice(shown).join("")}</Text>
        </Text>
      </Pressable>
      {/* The bubble's point, up toward the Geek. */}
      <View style={styles.tail} />
      {/* A tip's ×: closes it (Settings brings it back). */}
      {!!tip && (
        <Pressable
          onPress={() => {
            tapFeedback();
            hideGeekTip(tip);
          }}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={t("common.close")}
          style={({ pressed }) => [styles.close, pressed && { opacity: 0.5 }]}
        >
          <Ionicons name="close" size={16} color={colors.textSecondary} />
        </Pressable>
      )}
    </View>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    wrap: { alignItems: "center" },
    bubble: {
      alignSelf: "stretch",
      marginTop: 10,
      paddingVertical: 14,
      paddingHorizontal: 16,
      borderRadius: 22,
      borderWidth: 2,
      borderColor: colors.primary,
      backgroundColor: colors.surfaceSolid,
    },
    // A square turned on its corner, with only its top two sides drawn, over
    // the bubble's top edge.
    tail: {
      position: "absolute",
      // The room for a hat, the face, its margin, the bubble's margin, then
      // half the point up.
      top: HAT_ROOM + GEEK_HEIGHT + 8 + 10 - 8,
      width: 16,
      height: 16,
      backgroundColor: colors.surfaceSolid,
      borderTopWidth: 2,
      borderLeftWidth: 2,
      borderColor: colors.primary,
      transform: [{ rotate: "45deg" }],
    },
    text: { fontSize: 17, lineHeight: 24, fontWeight: "600", color: colors.text },
    caret: { color: colors.primary },
    // Room on the right of a tip's words for its ×.
    closable: { paddingRight: 40 },
    // The ×, in the bubble's top right corner.
    close: {
      position: "absolute",
      // The bubble's top (the hat's room, the face, its margin, the
      // bubble's margin), then 8 in.
      top: HAT_ROOM + GEEK_HEIGHT + 8 + 10 + 8,
      right: 10,
      width: 26,
      height: 26,
      borderRadius: 13,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceSecondary,
    },
    hidden: { color: "transparent" },
  });
