// The screens' side of the entry questions (see services/entryQuestions):
// one Alert each, one sentence, resolved with the answer. Dismissing one
// (Android's back button) resolves null: the cautious reading then holds.
import { Alert } from "react-native";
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
export const askCardExcess = (t: TFunction, extraText: string) =>
  new Promise<"older" | "credit" | null>((resolve) => {
    let done = false;
    const answer = (value: "older" | "credit" | null) => {
      if (done) return;
      done = true;
      resolve(value);
    };
    Alert.alert(
      t("home.card_excess_question", { amount: extraText }),
      undefined,
      [
        { text: t("home.card_excess_older"), onPress: () => answer("older") },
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
