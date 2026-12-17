// Shrinking a failing scenario: greedily remove events, check days, months
// and templates while the property still fails, and return the smallest
// scenario found. Deterministic; bounded by a time budget.
import type { Scenario } from "./types.ts";
import { cmpDay, cmpMoment, lastOfMonth, monthStartPlus } from "./days.ts";
import { scenarioEnd } from "./gen.ts";
import { withoutEvents } from "./properties.ts";

export interface ShrinkResult {
  scenario: Scenario;
  steps: number;
  tries: number;
  ms: number;
  /** True when the time budget ran out before no step could shrink further. */
  timedOut: boolean;
}

/** A tick entered at the setup moment: Setup's answer about an item due by then. */
const isSetupAnswer = (s: Scenario, i: number) => {
  const e = s.events[i];
  return (e.body.type === "tickPay" || e.body.type === "tickBill") && cmpMoment(e.enteredAt, s.start) <= 0;
};

const size = (s: Scenario) =>
  s.events.length * 4 + s.checkDays.length * 2 + (s.pay.length + s.bills.length) * 8 + (s.goal ? 1 : 0) + (s.rolloverFrom ? 1 : 0);

const withEnd = (s: Scenario, end: string): Scenario => ({
  ...s,
  note: /end=\d{4}-\d{2}-\d{2}/.test(s.note || "") ? s.note!.replace(/end=\d{4}-\d{2}-\d{2}/, `end=${end}`) : `${s.note || ""}; end=${end}`,
});

/**
 * Smallest scenario for which `fails` is still true. `fails` must be true
 * for `start`; a throw inside it counts as "does not fail" (the shrinker
 * never turns a real failure into a harness crash). `valid`, when given,
 * rejects candidates that are not real scenarios (for example a take-out
 * left larger than the savings once a move was dropped); a throw counts as
 * not valid.
 */
export const shrink = (start: Scenario, fails: (s: Scenario) => boolean, budgetMs = 4000, valid?: (s: Scenario) => boolean): ShrinkResult => {
  const t0 = Date.now();
  let best = start;
  let steps = 0;
  let tries = 0;
  let timedOut = false;
  const over = () => {
    if (Date.now() - t0 > budgetMs) timedOut = true;
    return timedOut;
  };
  const attempt = (candidate: Scenario) => {
    if (over()) return false;
    tries += 1;
    let bad = false;
    try {
      if (valid && !valid(candidate)) return false;
      bad = fails(candidate);
    } catch {
      bad = false;
    }
    if (bad && size(candidate) < size(best)) {
      best = candidate;
      steps += 1;
      return true;
    }
    return false;
  };

  let progress = true;
  while (progress && !over()) {
    progress = false;

    // 1. Months: cut the horizon after an earlier month.
    const end = scenarioEnd(best);
    for (let k = 0; ; k++) {
      const cut = lastOfMonth(monthStartPlus(best.start.day, k));
      if (cmpDay(cut, end) >= 0) break;
      const later = new Set(best.events.map((e, i) => (cmpDay(e.enteredAt.day, cut) > 0 ? i : -1)).filter((i) => i >= 0));
      const candidate = withEnd(
        { ...withoutEvents(best, later), checkDays: best.checkDays.filter((m) => cmpDay(m.day, cut) <= 0) },
        cut
      );
      if (candidate.checkDays.length && attempt(candidate)) {
        progress = true;
        break;
      }
    }

    // 2. Events, in chunks from large to single. Setup's answers (ticks
    // entered at the setup moment) stay: they say what the opening balance
    // already holds, so dropping one changes what the balance means.
    const removable = () => best.events.map((e, i) => (isSetupAnswer(best, i) ? -1 : i)).filter((i) => i >= 0);
    for (let chunk = Math.max(1, Math.floor(removable().length / 2)); chunk >= 1 && !over(); chunk = Math.floor(chunk / 2)) {
      for (let from = 0; from < removable().length && !over(); ) {
        const ids = removable();
        const drop = new Set<number>(ids.slice(from, from + chunk));
        if (attempt(withoutEvents(best, drop))) progress = true;
        else from += chunk;
      }
    }

    // 3. Check days: keep as few as still fail (try each alone first).
    if (best.checkDays.length > 1) {
      for (const m of [...best.checkDays]) {
        if (attempt({ ...best, checkDays: [m] })) {
          progress = true;
          break;
        }
      }
      for (let i = best.checkDays.length - 1; i >= 0 && best.checkDays.length > 1 && !over(); i--) {
        if (attempt({ ...best, checkDays: best.checkDays.filter((_, j) => j !== i) })) progress = true;
      }
    }

    // 4. Templates, with every event that names them.
    for (const kind of ["bills", "pay"] as const) {
      for (const t of [...best[kind]]) {
        const drop = new Set(
          best.events
            .map((e, i) => ("templateId" in e.body && (e.body as any).templateId === t.id ? i : -1))
            .filter((i) => i >= 0)
        );
        const stripped = withoutEvents(best, drop);
        if (attempt({ ...stripped, [kind]: best[kind].filter((x) => x.id !== t.id) })) progress = true;
      }
    }

    // 5. Simpler budget: no goal; a new budget instead of a legacy one.
    if (best.goal !== 0 && attempt({ ...best, goal: 0 })) progress = true;
    if (best.rolloverFrom !== undefined) {
      const { rolloverFrom: _dropped, ...rest } = best;
      if (attempt({ ...rest, note: (best.note || "").replace(/; legacy; rolloverFrom=\d{4}-\d{2}/, "") })) progress = true;
    }
  }
  // Keep check days inside the (possibly cut) horizon and sorted.
  best = { ...best, checkDays: [...best.checkDays].sort(cmpMoment) };
  return { scenario: best, steps, tries, ms: Date.now() - t0, timedOut };
};
