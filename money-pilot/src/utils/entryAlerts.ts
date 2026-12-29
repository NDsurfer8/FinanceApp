// The screens' side of the entry questions (see services/entryQuestions):
// one Alert each, one sentence, resolved with the answer. Dismissing one
// (Android's back button) resolves null: the cautious reading then holds.
import { Alert, Platform } from "react-native";
import type { TFunction } from "i18next";
import type { Answer } from "../services/entryQuestions";

const yesNo = (title: string, message: string | undefined, t: TFunction) =>
  new Promise<Answer>((resolve) => {
    let done = false;
    const answer = (value: Answer) => {
      if (done) return;
      done = true;
      resolve(value);
    };
    Alert.alert(
      title,
      message,
      [
        { text: t("common.no"), onPress: () => answer(false) },
        { text: t("common.yes"), onPress: () => answer(true) },
      ],
      { cancelable: true, onDismiss: () => answer(null) }
    );
  });

/**
 * D7: "Was this already in the balance you gave on <date>?". `about` names
 * the entry ("Coffee · $4.50"), as several may be asked about in a row.
 */
export const askInBalance = (
  t: TFunction,
  language: string,
  givenAt: number,
  about?: string
) =>
  yesNo(
    t("home.in_balance_question", {
      date: new Date(givenAt).toLocaleDateString(language, { month: "short", day: "numeric" }),
    }),
    about,
    t
  );

/**
 * The update-day question (README §8.5 round 3, D3): "Was your <amount>
 * <name> already in the <balance> balance you typed on <date>?".
 */
export const askUpdateInBalance = (
  t: TFunction,
  language: string,
  about: { amount: string; name: string; balance: string; givenAt: number }
) =>
  yesNo(
    t("update.in_balance_question", {
      amount: about.amount,
      name: about.name,
      balance: about.balance,
      date: new Date(about.givenAt).toLocaleDateString(language, { month: "short", day: "numeric" }),
    }),
    undefined,
    t
  );

/** D10: "Is this Rent for December?" */
export const askIsThisBill = (
  t: TFunction,
  language: string,
  name: string,
  occurrenceAt: number,
  about?: string
) =>
  yesNo(
    t("home.is_this_bill", {
      name,
      month: new Date(occurrenceAt).toLocaleDateString(language, { month: "long" }),
    }),
    about,
    t
  );

/**
 * D15: "You paid X more than Budget Geek knew you owed. Was it an older
 * balance, or is it a credit on your card?"
 */
export const askCardExcess = (t: TFunction, extraText: string, extra?: number) =>
  new Promise<"older" | "credit" | { older: number } | null>((resolve) => {
    let done = false;
    const answer = (value: "older" | "credit" | { older: number } | null) => {
      if (done) return;
      done = true;
      resolve(value);
    };
    // README §8.5 round 3 (P-6): "Part of it", only for someone who needs
    // it: a one-field amount (iOS's own prompt). Above 0 and below the
    // extra; anything else stores nothing (the extra stays a credit).
    const partOfIt =
      Platform.OS === "ios" && typeof extra === "number" && extra > 0
        ? [
            {
              text: t("card.part_of_it"),
              onPress: () =>
                Alert.prompt(
                  t("card.older_part_question", { extra: extraText }),
                  undefined,
                  [
                    { text: t("common.cancel"), style: "cancel" as const, onPress: () => answer(null) },
                    {
                      text: t("common.save"),
                      onPress: (value?: string) => {
                        const part = parseFloat(String(value ?? "").replace(/[^0-9.,-]/g, "").replace(",", "."));
                        answer(Number.isFinite(part) && part > 0 && part < extra ? { older: part } : null);
                      },
                    },
                  ],
                  "plain-text",
                  "",
                  "decimal-pad"
                ),
            },
          ]
        : [];
    Alert.alert(
      t("home.card_excess_question", { amount: extraText }),
      undefined,
      [
        { text: t("home.card_excess_older"), onPress: () => answer("older") },
        ...partOfIt,
        { text: t("home.card_credit"), onPress: () => answer("credit") },
      ],
      { cancelable: true, onDismiss: () => answer(null) }
    );
  });

/**
 * D11: "Two amounts were entered for Rent. Which is right?", one button
 * per amount (at most three, as Android allows). Resolves the index
 * chosen; dismissing resolves null (the cautious amount holds and it is
 * asked again).
 */
export const askWhichAmount = (t: TFunction, name: string, amounts: string[]) =>
  new Promise<number | null>((resolve) => {
    let done = false;
    const answer = (value: number | null) => {
      if (done) return;
      done = true;
      resolve(value);
    };
    Alert.alert(
      t("home.tick_conflict_question", { name }),
      undefined,
      amounts.slice(0, 3).map((text, index) => ({ text, onPress: () => answer(index) })),
      { cancelable: true, onDismiss: () => answer(null) }
    );
  });

/**
 * Round 3 (README §8.5 Q-A, P-3, P-7): an entry marked a possible
 * duplicate, asked once when it is opened (never while saving). `question`
 * is the sentence (dup.question_tick or dup.question_apple_pay). Resolves
 * "same" or "different"; dismissing resolves null: nothing is stored, the
 * marker stays, and the cautious reading holds (spending counts, income is
 * held).
 */
export const askDuplicate = (t: TFunction, question: string) =>
  new Promise<"same" | "different" | null>((resolve) => {
    let done = false;
    const answer = (value: "same" | "different" | null) => {
      if (done) return;
      done = true;
      resolve(value);
    };
    Alert.alert(
      question,
      undefined,
      [
        { text: t("dup.different"), onPress: () => answer("different") },
        { text: t("dup.same"), onPress: () => answer("same") },
      ],
      { cancelable: true, onDismiss: () => answer(null) }
    );
  });
