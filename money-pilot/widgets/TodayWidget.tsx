// The home-screen widget: what is left to spend today.
//
// This function runs inside the widget, apart from the app, so it can use
// only what it is given: its props and the SwiftUI pieces imported here.
// The app fills it in ahead of time, one entry per day (see
// src/hooks/useTodayWidget.ts), so the number is right each morning even
// when the app has not been opened.
import {
  HStack,
  Image,
  Link,
  ProgressView,
  Spacer,
  Text,
  VStack,
} from "@expo/ui/swift-ui";
import {
  background,
  containerBackground,
  font,
  foregroundStyle,
  frame,
  shapes,
  widgetURL,
  lineLimit,
  minimumScaleFactor,
  opacity,
  progressViewStyle,
  tint,
} from "@expo/ui/swift-ui/modifiers";
import { createWidget, type WidgetEnvironment } from "expo-widgets";

export type TodayWidgetProps = {
  /** The amount, already formatted ("$42.50"). Empty when there is none. */
  amount: string;
  /** The small line above it ("Left to spend today"). */
  caption: string;
  /** A line shown instead of an amount ("Open Budget Geek to update"). */
  note: string;
  /** A small second line under the amount ("$1,240 · This month"). */
  detail?: string;
  /** Amber amount and bar: short, or over the amount. */
  warn?: boolean;
  /** How much of today's amount is spent, 0 to 1. Leave out for no bar. */
  progress?: number;
  /** The labels of the medium widget's two buttons. */
  affordLabel?: string;
  addLabel?: string;
};

const TodayWidget = (
  props: TodayWidgetProps,
  environment: WidgetEnvironment
) => {
  "widget";
  // Everything used in here goes by the name it is imported under: the
  // widget runs apart from the app and looks these up by name, so an
  // import renamed with "as" is not found.
  // Always black and white on frosted glass, whatever the app's colour
  // theme: the text is the system's own ink, dark on a light home screen
  // and light on a dark one. On a Clear or Tinted home screen the frosting
  // goes too and the system's glass shows the wallpaper through.
  const mode = environment.widgetRenderingMode;
  const card =
    mode && mode !== "fullColor"
      ? "#00000000"
      : ({ type: "material", material: "ultraThin" } as const);
  const ink = { type: "hierarchical", style: "primary" } as const;
  const quiet = { type: "hierarchical", style: "secondary" } as const;
  // The one colour on the widget: the app's own amber when the number is
  // money you do not have.
  const figure = props.warn ? "#fbbf24" : ink;
  // The small widget is one tap target: it opens Quick add. The medium one
  // has two buttons of its own: "Can I afford it?" and Quick add.
  const medium = environment.widgetFamily === "systemMedium";
  const chip = { type: "hierarchical", style: "quaternary" } as const;
  return (
    <HStack
      alignment="center"
      spacing={12}
      modifiers={
        !medium && props.amount
          ? [
              containerBackground(card, "widget"),
              widgetURL("budgetgeek://quick-add"),
            ]
          : [containerBackground(card, "widget")]
      }
    >
    <VStack alignment="leading" spacing={4}>
      <Text
        modifiers={[
          font({ size: 13, weight: "semibold", design: "rounded" }),
          foregroundStyle(quiet),
          opacity(0.9),
          lineLimit(1),
          minimumScaleFactor(0.8),
        ]}
      >
        {props.caption}
      </Text>
      <Spacer />
      {props.amount ? (
        <Text
          modifiers={[
            font({ size: 36, weight: "heavy", design: "rounded" }),
            foregroundStyle(figure),
            lineLimit(1),
            minimumScaleFactor(0.5),
          ]}
        >
          {props.amount}
        </Text>
      ) : null}
      {props.amount && props.progress !== undefined ? (
        <ProgressView
          value={props.progress}
          modifiers={[
            progressViewStyle("linear"),
            tint(figure),
          ]}
        />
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
    <Spacer />
    {medium ? (
      <VStack spacing={8}>
        <Link destination="budgetgeek://afford">
          <HStack
            spacing={5}
            modifiers={[
              frame({ minWidth: 100, maxWidth: 100, minHeight: 46, maxHeight: 46 }),
              background(chip, shapes.capsule()),
            ]}
          >
            <Image
              systemName="tag.fill"
              size={14}
              modifiers={[foregroundStyle(ink)]}
            />
            <Text
              modifiers={[
                font({ size: 13, weight: "semibold", design: "rounded" }),
                foregroundStyle(ink),
                lineLimit(1),
                minimumScaleFactor(0.6),
              ]}
            >
              {props.affordLabel || "Afford it?"}
            </Text>
          </HStack>
        </Link>
        <Link destination="budgetgeek://quick-add">
          <HStack
            spacing={5}
            modifiers={[
              frame({ minWidth: 100, maxWidth: 100, minHeight: 46, maxHeight: 46 }),
              background(chip, shapes.capsule()),
            ]}
          >
            <Image
              systemName="sparkles"
              size={14}
              modifiers={[foregroundStyle(ink)]}
            />
            <Text
              modifiers={[
                font({ size: 13, weight: "semibold", design: "rounded" }),
                foregroundStyle(ink),
                lineLimit(1),
                minimumScaleFactor(0.6),
              ]}
            >
              {props.addLabel || "Quick add"}
            </Text>
          </HStack>
        </Link>
      </VStack>
    ) : null}
    </HStack>
  );
};

export default createWidget<TodayWidgetProps>("TodayWidget", TodayWidget, {
  amount: "",
  caption: "Budget Geek",
  note: "Open the app to see today’s number",
  affordLabel: "Afford it?",
  addLabel: "Quick add",
});
