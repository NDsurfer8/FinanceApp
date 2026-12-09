// The home-screen widget: what is left to spend today.
//
// This function runs inside the widget, apart from the app, so it can use
// only what it is given: its props and the SwiftUI pieces imported here.
// The app fills it in ahead of time, one entry per day (see
// src/hooks/useTodayWidget.ts), so the number is right each morning even
// when the app has not been opened.
import { Spacer, Text, VStack } from "@expo/ui/swift-ui";
import {
  containerBackground,
  font,
  foregroundStyle,
  lineLimit,
  minimumScaleFactor,
} from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

export type TodayWidgetProps = {
  /** The amount, already formatted ("$42.50"). Empty when there is none. */
  amount: string;
  /** The small line above it ("Left to spend today"). */
  caption: string;
  /** A line shown instead of an amount ("Open Hang Loose to update"). */
  note: string;
  /** The card colour, following the app's colour theme. */
  background: string;
  /** A small second line under the amount ("$1,240 · This month"). */
  detail?: string;
  /** Amber amount: spending has run past what is in hand. */
  warn?: boolean;
  /** Glass theme: a frosted card with no colour of its own. */
  glass?: boolean;
};

const TodayWidget = (
  props: TodayWidgetProps,
  environment: WidgetEnvironment
) => {
  "widget";
  // On a Clear or Tinted home screen the card gives up its own colour, so
  // the system's glass shows the wallpaper through it.
  const mode = environment.widgetRenderingMode;
  // In the Glass theme the card is frosted, the closest iOS lets a widget
  // come to see-through on an ordinary home screen, and the text follows
  // light and dark mode.
  const background =
    mode && mode !== "fullColor"
      ? "#00000000"
      : props.glass
        ? ({ type: "material", material: "ultraThin" } as const)
        : props.background;
  const ink = props.glass
    ? ({ type: "hierarchical", style: "primary" } as const)
    : "#ffffff";
  const quiet = props.glass
    ? ({ type: "hierarchical", style: "secondary" } as const)
    : "#ffffff";
  return (
    <VStack
      alignment="leading"
      spacing={2}
      modifiers={[containerBackground(background, "widget")]}
    >
      <Text
        modifiers={[
          font({ size: 13, weight: "semibold", design: "rounded" }),
          foregroundStyle(quiet),
        ]}
      >
        {props.caption}
      </Text>
      <Spacer />
      {props.amount ? (
        <Text
          modifiers={[
            font({ size: 34, weight: "heavy", design: "rounded" }),
            foregroundStyle(props.warn ? "#fbbf24" : ink),
            minimumScaleFactor(0.5),
          ]}
        >
          {props.amount}
        </Text>
      ) : null}
      {props.amount && props.detail ? (
        <Text
          modifiers={[
            font({ size: 12, weight: "medium", design: "rounded" }),
            foregroundStyle(quiet),
            lineLimit(1),
            minimumScaleFactor(0.7),
          ]}
        >
          {props.detail}
        </Text>
      ) : null}
      {props.amount ? null : (
        <Text
          modifiers={[
            font({ size: 15, weight: "medium", design: "rounded" }),
            foregroundStyle(ink),
          ]}
        >
          {props.note}
        </Text>
      )}
    </VStack>
  );
};

export default createWidget<TodayWidgetProps>("TodayWidget", TodayWidget, {
  amount: "",
  caption: "Hang Loose",
  note: "Open the app to see today’s number",
  background: "#0e8d6b",
});
