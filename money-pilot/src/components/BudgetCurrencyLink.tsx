// Keeps the currency with the budget (README §2.1, D11): every phone on a
// budget shows and rounds in the budget's currency, whatever the phone is
// set to. Changing it relabels amounts; it never converts them. Renders
// nothing.
import { useEffect } from "react";
import { useAuth } from "../hooks/useAuth";
import { useData } from "../contexts/DataContext";
import { useCurrency } from "../contexts/CurrencyContext";
import { saveBudgetCurrency } from "../services/savingsPlanSync";
import { budgetUid } from "../services/sharedBudget";
import { cleanCurrency } from "../utils/budgetCurrency";

export const BudgetCurrencyLink = () => {
  const { user } = useAuth();
  const uid = user?.uid ?? null;
  const { budgetPlan, updateBudgetPlan, hasLoadedOnce } = useData();
  const { linkBudget, phoneCurrency } = useCurrency();
  const code = cleanCurrency(budgetPlan.currency);

  useEffect(() => {
    linkBudget(
      code,
      uid
        ? (next: string) => {
            // Shown at once; the budget's own answer replaces it.
            updateBudgetPlan((current) => ({ ...current, currency: next }));
            saveBudgetCurrency(uid, next)
              .then((plan) => plan && updateBudgetPlan(() => plan))
              .catch(() => {});
          }
        : null
    );
  }, [code, uid, linkBudget, updateBudgetPlan]);

  // A budget made before the currency was kept with it takes its owner's
  // phone currency, once, so a partner sees the same unit from then on.
  useEffect(() => {
    if (!uid || !hasLoadedOnce || code || !phoneCurrency) return;
    if (budgetPlan.rev <= 0 || budgetUid(uid) !== uid) return;
    saveBudgetCurrency(uid, phoneCurrency)
      .then((plan) => plan && updateBudgetPlan(() => plan))
      .catch(() => {});
  }, [uid, hasLoadedOnce, code, phoneCurrency, budgetPlan.rev, updateBudgetPlan]);

  // Signed out: back to the phone's own choice.
  useEffect(() => () => linkBudget(null, null), [linkBudget]);

  return null;
};
