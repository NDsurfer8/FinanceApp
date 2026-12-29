// Words for notifications, which are written away from the screens: in the
// app's language when its translations are loaded, else in English (the
// same words, so tests and a cold start read the same).
import i18next from "i18next";

export const say = (
  key: string,
  english: string,
  values: Record<string, string | number> = {}
): string => {
  const full = `notify.${key}`;
  if (i18next.isInitialized && i18next.exists(full)) {
    return i18next.t(full, values) as string;
  }
  return english.replace(/\{\{(\w+)\}\}/g, (_, name) => String(values[name] ?? ""));
};

/** Words under any key (not only notify.*), in English until they are loaded. */
export const sayKey = (full: string, english: string): string =>
  i18next.isInitialized && i18next.exists(full) ? (i18next.t(full) as string) : english;

/** A short date in the app's language ("Dec 24"). */
export const shortDay = (timestamp: number) =>
  new Date(timestamp).toLocaleDateString(
    i18next.isInitialized ? i18next.language : "en-US",
    { month: "short", day: "numeric" }
  );
