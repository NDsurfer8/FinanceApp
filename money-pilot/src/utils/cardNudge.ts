// After a card payment (or a new amount owed) shows card debt the app had
// not counted as spending: one banner, with the way to put today's number
// right (see showsUnseenDebt in services/creditCard).
import type { TFunction } from "i18next";
import { showToast } from "../components/Toast";
import { openScreen } from "./rootNavigation";

export const askForBalance = (t: TFunction) =>
  showToast({
    message: t("home.card_unseen_debt"),
    kind: "problem",
    long: true,
    actionLabel: t("home.update_balance"),
    onAction: () => openScreen("CatchUp"),
  });
