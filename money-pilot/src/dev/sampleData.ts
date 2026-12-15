// A made-up budget for trying the app out in development. No React and no
// device APIs here, so it can be tested. Nothing in it comes from, or is
// ever written to, a real account.
//
// Everything is placed relative to `now`, so it is a realistic month in
// progress whenever it is opened: two paychecks (the 1st and the 16th),
// bills through the month (some on autopay, some ticked, some still to
// pay), a monthly saving, and everyday spending that is a little under the
// daily amount on most days and well over on a few. Gas goes on a credit
// card (so there is something owed on it), and a little has been moved
// into the savings jar. The month before is complete, so there are real
// savings to carry over.

/** The monthly saving that goes with the sample budget. */
export const SAMPLE_GOAL = 300;

const PAY = 2100;
const BILLS = [
  { key: "rent", name: "Rent", amount: 1200, day: 1, category: "Rent", autoPay: false },
  { key: "streaming", name: "Streaming", amount: 16, day: 5, category: "Subscriptions", autoPay: true },
  { key: "phone", name: "Phone", amount: 65, day: 12, category: "Phone", autoPay: true },
  { key: "internet", name: "Internet", amount: 60, day: 18, category: "Internet", autoPay: false },
  { key: "insurance", name: "Car insurance", amount: 140, day: 22, category: "Insurance", autoPay: true },
  { key: "gym", name: "Gym", amount: 35, day: 27, category: "Health", autoPay: false },
];
// A week of everyday spending, repeated: quiet days and heavy ones.
const WEEK: [number, string, string][] = [
  [52.4, "Groceries", "Food"],
  [0, "", ""],
  [18.75, "Lunch", "Food"],
  [71.2, "Gas", "Transportation"],
  [34, "Pharmacy", "Health"],
  [9.5, "Coffee", "Food"],
  [96.3, "Dinner out", "Food"],
];

export const buildSampleBudget = (now: Date, uid: string) => {
  const year = now.getFullYear();
  const month = now.getMonth();
  const today = now.getDate();
  const noon = (offset: number, day: number) =>
    new Date(year, month + offset, day, 12).getTime();
  const morning = (offset: number, day: number) =>
    new Date(year, month + offset, day, 9).getTime();
  const lastDay = (offset: number) =>
    new Date(year, month + offset + 1, 0).getDate();

  const template = (
    key: string,
    type: "income" | "expense",
    name: string,
    amount: number,
    day: number,
    category: string,
    autoPay = false
  ) => ({
    id: `sample-${key}`,
    name,
    amount,
    type,
    category,
    frequency: "monthly" as const,
    startDate: noon(-2, day),
    isActive: true,
    userId: uid,
    ...(autoPay ? { autoPay: true } : {}),
    createdAt: morning(-2, 1),
    updatedAt: morning(-2, 1),
  });
  const recurringTransactions: any[] = [
    template("pay-1", "income", "Paycheck", PAY, 1, "Salary"),
    template("pay-2", "income", "Paycheck", PAY, 16, "Salary"),
    ...BILLS.map((bill) =>
      template(bill.key, "expense", bill.name, bill.amount, bill.day, bill.category, bill.autoPay)
    ),
  ];

  let count = 0;
  const transactions: any[] = [];
  const add = (fields: any, offset: number, day: number) =>
    transactions.push({
      id: `sample-${offset === 0 ? "now" : "before"}-${++count}`,
      userId: uid,
      isManual: true,
      date: noon(offset, day),
      createdAt: morning(offset, day),
      updatedAt: morning(offset, day),
      ...fields,
    });
  /** A repeating item ticked as received or paid. */
  const tick = (item: any, offset: number, day: number) =>
    add(
      {
        description: item.name,
        amount: item.amount,
        category: item.category,
        type: item.type,
        recurringTransactionId: item.id,
        paidByCheck: true,
      },
      offset,
      day
    );
  const spend = (offset: number, day: number) => {
    const [amount, description, category] = WEEK[(day - 1) % WEEK.length];
    if (amount > 0) {
      add(
        {
          description,
          amount,
          category,
          type: "expense",
          paymentType: description === "Gas" ? "credit" : "debit",
        },
        offset,
        day
      );
    }
  };
  /** Money moved into the savings jar. */
  const toJar = (amount: number, offset: number, day: number) =>
    add(
      {
        description: "Added to savings",
        amount,
        category: "Savings",
        type: "expense",
        toSavings: true,
      },
      offset,
      day
    );

  // Last month: finished and fully tracked.
  recurringTransactions.forEach((item) =>
    tick(item, -1, Math.min(new Date(item.startDate).getDate(), lastDay(-1)))
  );
  for (let day = 1; day <= lastDay(-1); day++) spend(-1, day);
  toJar(120, -1, 20);

  // This month, up to today. Income and the bills not on autopay are
  // ticked once their day has come; the internet bill is left unpaid for a
  // couple of days, to show an overdue one.
  recurringTransactions.forEach((item) => {
    const day = new Date(item.startDate).getDate();
    if (item.autoPay) return;
    const from = item.id === "sample-internet" ? day + 2 : day;
    if (today >= from) tick(item, 0, day);
  });
  for (let day = 1; day < today; day++) spend(0, day);
  // A good day's leftover, put in the jar (on an earlier day this month).
  if (today > 3) toJar(40, 0, today - 2);
  // Today's coffee, dated no later than now so it is never "to come".
  add({ description: "Coffee", amount: 4.75, category: "Food", type: "expense" }, 0, today);
  const coffee = transactions[transactions.length - 1];
  coffee.date = Math.min(coffee.date, now.getTime());
  coffee.createdAt = Math.min(coffee.createdAt, now.getTime());

  return { transactions, recurringTransactions };
};
