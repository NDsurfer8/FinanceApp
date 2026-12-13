// The home-screen widget: what is left to spend today.
//
// This function runs inside the widget, apart from the app, so it can use
// only what it is given: its props and the SwiftUI pieces imported here.
// The app fills it in ahead of time, one entry per day (see
// src/hooks/useTodayWidget.ts), so the number is right each morning even
// when the app has not been opened.
import {
  Gauge,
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
  gaugeStyle,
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
  /** The app's theme colour, and its colour for money you do not have. */
  color?: string;
  warnColor?: string;
  /** The amount in whole units ("$42"), for the Lock Screen ring. */
  compact?: string;
  /** How much of today's amount is left, 0 to 1, for the ring. */
  level?: number;
  /** One line for above the clock ("$42 left today"). */
  inline?: string;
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
  const fullColor = !mode || mode === "fullColor";
  const card = fullColor
    ? ({ type: "material", material: "ultraThin" } as const)
    : "#00000000";
  const ink = { type: "hierarchical", style: "primary" } as const;
  const quiet = { type: "hierarchical", style: "secondary" } as const;
  // The amount in the system's own ink (white on a dark home screen, as the
  // app's numbers are), or the warning colour when it is money you do not
  // have. The bar under it carries the theme's colour. On a Tinted or Clear
  // home screen, and on the Lock Screen, the system draws both in its ink.
  const figure = props.warn ? props.warnColor || "#fbbf24" : ink;
  const bar = props.warn
    ? props.warnColor || "#fbbf24"
    : fullColor && props.color
    ? props.color
    : ink;
  const family = environment.widgetFamily;

  // The Lock Screen. A tap opens Today.
  // Above the clock: one line.
  if (family === "accessoryInline") {
    return (
      <Text modifiers={[widgetURL("budgetgeek://today")]}>
        {props.inline || props.caption}
      </Text>
    );
  }
  // The ring: what is left of today's amount, with the amount inside.
  if (family === "accessoryCircular") {
    return props.amount ? (
      <Gauge
        value={props.level ?? 1}
        currentValueLabel={
          <Text
            modifiers={[
              font({ size: 15, weight: "bold", design: "rounded" }),
              lineLimit(1),
              minimumScaleFactor(0.5),
            ]}
          >
            {props.compact || props.amount}
          </Text>
        }
        modifiers={[
          gaugeStyle("circularCapacity"),
          containerBackground("#00000000", "widget"),
          widgetURL("budgetgeek://today"),
        ]}
      />
    ) : (
      <Image
        systemName="dollarsign.circle"
        size={30}
        modifiers={[
          containerBackground("#00000000", "widget"),
          widgetURL("budgetgeek://today"),
        ]}
      />
    );
  }
  // The rectangle: the caption, the amount, and the month beside it.
  if (family === "accessoryRectangular") {
    return (
      <HStack
        modifiers={[
          containerBackground("#00000000", "widget"),
          widgetURL("budgetgeek://today"),
        ]}
      >
        <VStack alignment="leading" spacing={1}>
          <Text
            modifiers={[
              font({ size: 12, weight: "semibold", design: "rounded" }),
              foregroundStyle(quiet),
              lineLimit(1),
              minimumScaleFactor(0.7),
            ]}
          >
            {props.caption}
          </Text>
          <Text
            modifiers={[
              font({ size: props.amount ? 24 : 14, weight: props.amount ? "heavy" : "medium", design: "rounded" }),
              lineLimit(props.amount ? 1 : 2),
              minimumScaleFactor(0.5),
            ]}
          >
            {props.amount || props.note}
          </Text>
          {props.amount && props.detail ? (
            <Text
              modifiers={[
                font({ size: 11, weight: "medium", design: "rounded" }),
                foregroundStyle(quiet),
                lineLimit(1),
                minimumScaleFactor(0.7),
              ]}
            >
              {props.detail}
            </Text>
          ) : null}
        </VStack>
        <Spacer />
      </HStack>
    );
  }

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
            tint(bar),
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
