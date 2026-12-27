import { useEffect } from "react";
import { Platform } from "react-native";
import { requireOptionalNativeModule } from "expo";
import { useTranslation } from "react-i18next";
import { useCurrency } from "../contexts/CurrencyContext";
import { useTheme } from "../contexts/ThemeContext";
import { shortfallOf } from "../services/monthSummary";
import type { Carried, LaterMonth } from "../services/monthSummary";
import { widgetLaterDays, widgetReadingOn, widgetSlice } from "../services/widgetFigures";
import type { WidgetMonth } from "../services/widgetFigures";

/**
 * Keeps the home-screen widget in step with the Budget tab.
 *
 * The widget cannot work anything out for itself, so it is handed one
 * entry per day from today to the end of the month: today's is the number
 * on screen, the following days are what the same plan gives if nothing
 * more is spent. Opening the app corrects them. After the month ends the
 * widget asks to be opened, since a new month needs fresh figures.
 *
 * Does nothing on Android, or in a build made before the widget was added.
 */
/** How long the entries must stay unchanged before the later days are worked out. */
const WIDGET_DEBOUNCE_MS = 150;
/** A slice of later days runs until this much time has passed (at least one day). */
const WIDGET_SLICE_MS = 8;

export const useTodayWidget = (
  /** The current month's figures, or null while another month is shown. */
  month: {
    income: any[];
    expenses: any[];
    left: number;
    /** The monthly saving kept back in `left`. */
    saving: number;
    /** The budget was in use before this month: see summarizeMonth. */
    usedBefore: boolean;
    hasIncome: boolean;
    /** Money from earlier months (see monthSummary.cashInHand). */
    carried?: Carried;
    /** The months after this one (see monthSummary.laterMonthsOf). */
    later?: LaterMonth[];
    /** What is owed on the card now: held, and a credit is not cash (MR-69). */
    card?: number;
    /** Reads a later day as Today will read it then (widgetFigures). */
    onDay?: WidgetMonth["onDay"];
  } | null,
  todayKey: string
) => {
  const { t, i18n } = useTranslation();
  const { formatCurrency, getCurrencySymbol, isCurrencySymbolAfter } = useCurrency();
  const { colors } = useTheme();

  useEffect(() => {
    // The amount in whole units, for the small Lock Screen ring ("$42").
    const compact = (amount: number) => {
      const whole = Math.round(Math.abs(amount)).toLocaleString(i18n.language);
      const symbol = getCurrencySymbol();
      return isCurrencySymbolAfter() ? `${whole} ${symbol}` : `${symbol}${whole}`;
    };
    if (!month || Platform.OS !== "ios") return;
    if (!requireOptionalNativeModule("ExpoWidgets")) return;
    // Today's entry is written at once, from the figures Today has (the
    // month read now). The later days, each Today's own full reading of
    // that day, are then worked out one slice per idle callback, so a save
    // never waits on them; the whole timeline is written when they are done.
    // A newer change (or leaving the screen) cancels a build under way. If
    // the app is suspended before the later days are done, the widget keeps
    // today's entry and, from tomorrow's midnight, asks to open the app.
    let cancelled = false;
    let idle: number | null = null;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const whenIdle: ((run: () => void) => number) | undefined = (globalThis as any).requestIdleCallback;
    const later = (run: () => void) => {
      const go = () => {
        if (!cancelled) run();
      };
      if (whenIdle) idle = whenIdle(go);
      else timer = setTimeout(go, 0);
    };
    try {
      const widget = require("../../widgets/TodayWidget").default;
      const now = new Date();
      const nextMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
      const openApp = {
        detail: "",
        warn: false,
        amount: "",
        caption: t("widget.app_name"),
        note: t("widget.open_app"),
        affordLabel: t("widget.afford"),
        addLabel: t("quick.title"),
        inline: t("widget.app_name"),
        color: colors.primary,
        warnColor: colors.warning,
      };

      if (!month.hasIncome) {
        widget.updateSnapshot({ ...openApp, note: t("widget.add_income") });
        return;
      }

      // One day's entry: the same reading as the card in the app, today's
      // amount and the month beside it, or, when nothing is in hand until
      // payday, how far short and what the month has once the pay arrives.
      // A later day is Today's reading of that day, nothing more entered or
      // ticked (round 4: any pay still unticked after its day is overdue
      // from the next day on).
      const entryOf = (at: Date, { reading, left: dayLeft, saving: daySaving }: ReturnType<typeof widgetReadingOn>) => {
        const waiting = reading?.waiting;
        // Short until P, with or without repeating pay (README §4.2).
        const held = reading?.held;
        // The day the money in hand is counted up to, as on the card: for
        // pay that is late, tomorrow at the earliest, never a day gone by.
        const payday = held
          ? new Date(held.until).toLocaleDateString(i18n.language, {
              month: "short",
              day: "numeric",
            })
          : "";
        const tight = !!held && held.inHand <= 0;
        // No repeating pay, and A the smaller of A and L (README D4, D23).
        const basis = reading?.basis as { kind?: string; pool?: number; until?: number } | undefined;
        const hand =
          basis?.kind === "hand" && typeof basis.pool === "number" && typeof basis.until === "number"
            ? { pool: basis.pool, until: basis.until }
            : null;
        const second = (amount: number, label: string) =>
          `${formatCurrency(amount)} · ${label}`;
        // Over for the whole month, or over today's amount: say by how much.
        // Said the same way as the card: into the saving, or over by the
        // overspend alone.
        const shortfall = shortfallOf(dayLeft, daySaving);
        const overMonth = !reading && !!shortfall;
        const overToday = !!reading && !tight && reading.left < 0;
        // The figure shown, as a number: how far short, what the month is
        // over by, or what is left of today (by how much over, when over).
        const figure = tight
          ? held.short
          : shortfall && overMonth
          ? shortfall.amount
          : Math.abs(reading?.left ?? 0);
        const minus = tight && held.short > 0;
        const progress = tight || overMonth
          ? 1
          : reading && reading.perDay > 0
          ? Math.min(Math.max(reading.spentToday / reading.perDay, 0), 1)
          : 0;
        const caption = tight
          ? t(held.short > 0 ? "home.short_until" : "home.until_date", {
              date: payday,
            })
          : overMonth
          ? t(shortfall?.intoSavings ? "home.into_savings" : "home.over_by")
          : overToday
          ? t("home.today_over")
          : t("widget.caption");
        const amount = minus ? `−${formatCurrency(figure)}` : formatCurrency(figure);
        const warn = overMonth || overToday || minus;
        return {
          date: at,
          props: {
            // Short until payday carries a minus, as on the card, so the
            // warning-coloured figure cannot be read as money to spend.
            amount,
            caption,
            // The warning colour whenever the number is money you do not have.
            warn,
            // Short until payday: the caption and the amount say it all.
            // Beside it, the one "Left to spend" (README D4, D5): the
            // smaller of what is in hand until payday (A) and the month's
            // plan (L), as Spent and How Today show it.
            // With no repeating pay, A is today's "hand" basis (A + today's
            // spending, up to the 1st of next month), as Spent shows it: the
            // widget said "this month" with L even when A was smaller (it11
            // review, defect 2).
            detail: tight || overMonth
              ? ""
              : waiting && waiting.available < dayLeft
              ? second(Math.max(waiting.available, 0), t("home.until_date", { date: payday }))
              : !waiting && hand
              ? second(
                  Math.max(hand.pool - (reading?.spentToday ?? 0), 0),
                  t("home.until_date", {
                    date: new Date(hand.until).toLocaleDateString(i18n.language, { month: "short", day: "numeric" }),
                  })
                )
              : second(Math.max(dayLeft, 0), t("home.this_month")),
            // Today's amount used so far; full when there is none to use.
            progress,
            note: "",
            affordLabel: t("widget.afford"),
            addLabel: t("quick.title"),
            color: colors.primary,
            warnColor: colors.warning,
            // The Lock Screen: the ring shows what is left of today (empty
            // when over or short), the line above the clock says it in words.
            compact: minus ? `−${compact(figure)}` : compact(figure),
            level: warn ? 0 : 1 - progress,
            inline: warn || tight
              ? `${amount} · ${caption}`
              : t("widget.inline", { amount }),
          },
        };
      };
      const entries: { date: Date; props: Record<string, unknown> }[] = [entryOf(now, widgetReadingOn(month, now, true))];
      const days = widgetLaterDays(now);
      // At once: today's entry, then "open the app" from tomorrow's
      // midnight until the later days are written.
      widget.updateTimeline([...entries, { date: days[0] ?? nextMonth, props: openApp }]);
      let next = 0;
      const slice = () => {
        try {
          const done = widgetSlice(month, days, next, WIDGET_SLICE_MS);
          for (const { at, day } of done.readings) entries.push(entryOf(at, day));
          next = done.next;
          if (next < days.length) {
            later(slice);
            return;
          }
          entries.push({ date: nextMonth, props: openApp });
          widget.updateTimeline(entries);
        } catch (error) {
          console.warn("Widget update skipped:", error);
        }
      };
      if (days.length) timer = setTimeout(() => later(slice), WIDGET_DEBOUNCE_MS);
    } catch (error) {
      // The widget is a nicety: never let it disturb the app.
      console.warn("Widget update skipped:", error);
    }
    return () => {
      cancelled = true;
      if (timer !== null) clearTimeout(timer);
      if (idle !== null) (globalThis as any).cancelIdleCallback?.(idle);
    };
    // todayKey: recompute when the day changes while the app stays open.
  }, [month, todayKey, t, formatCurrency, i18n.language, colors.primary, colors.warning]);
};

/**
 * Leaves the widget asking to open the app, with no money on it: after
 * signing out or deleting the account, the home screen must not keep
 * showing that budget's figures.
 */
export const clearTodayWidget = () => {
  if (Platform.OS !== "ios" || !requireOptionalNativeModule("ExpoWidgets")) return;
  try {
    const i18n = require("i18next").default;
    const widget = require("../../widgets/TodayWidget").default;
    widget.updateSnapshot({
      detail: "",
      warn: false,
      amount: "",
      caption: i18n.t("widget.app_name"),
      note: i18n.t("widget.open_app"),
      affordLabel: i18n.t("widget.afford"),
      addLabel: i18n.t("quick.title"),
      inline: i18n.t("widget.app_name"),
    });
  } catch {
    // A build without the widget: nothing to clear.
  }
};
