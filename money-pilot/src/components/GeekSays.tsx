import React, { useEffect, useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useReducedMotion } from "react-native-reanimated";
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
 */
export const GeekSays: React.FC<{ text: string; mood?: Mood }> = ({ text, mood = "rich" }) => {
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
    <View style={styles.wrap}>
      <DayMood mood={mood} />
      <Pressable
        onPress={() => setShown(pieces.length)}
        accessible
        accessibilityLabel={text}
        style={styles.bubble}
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
    hidden: { color: "transparent" },
  });
