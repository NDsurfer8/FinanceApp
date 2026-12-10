// A household's budget over three years, for checking the spreadsheet
// export: repeating pay and bills, bills paid by hand (and some not paid),
// refunds, balance corrections, months with nothing in them, entries dated
// after "today", and descriptions a spreadsheet could mistake for formulas.

export const noon = (year: number, month: number, day: number) =>
  new Date(year, month, day, 12).getTime();

/** "Today" for the sample: 9 December 2026. */
export const SAMPLE_NOW = noon(2026, 11, 9);

/** Descriptions that must arrive in the file as the plain text they are. */
export const AWKWARD_TEXT = [
  "=SUM(A1:A9)",
  "+1 555 0100 plumber",
  "-cmd|' /C calc'!A0",
  "@home supplies",
  'Café & <Bar> "Luna"',
  "  two leading spaces",
  "Sushi 🍣 night",
  "broken \ud83d emoji",
  "مطعم الشام",
  "tab\there\u0007bell",
];

export const buildSample = () => {
  let nextId = 1;
  const transactions: any[] = [];
  const add = (
    type: "income" | "expense",
    amount: number,
    date: number,
    description: string,
    category: string,
    extra: any = {}
  ) => {
    transactions.push({
      id: `tx${nextId++}`,
      type,
      amount,
      date,
      description,
      category,
      createdAt: date,
      ...extra,
    });
  };

  // 2024: the app was tried for a few months, then put away. Nothing at
  // all from July 2024 to the end of that year.
  add("income", 2800, noon(2024, 2, 1), "Paycheck", "Salary");
  add("expense", 1400, noon(2024, 2, 2), "Rent", "Rent");
  add("expense", 61.37, noon(2024, 2, 14), "Groceries", "Food");
  add("income", 2800, noon(2024, 3, 1), "Paycheck", "Salary");
  add("expense", 1400, noon(2024, 3, 2), "Rent", "Rent");
  add("expense", 48.2, noon(2024, 5, 20), "Train tickets", "Transport");

  // From 2025 on: repeating items.
  const recurring: any[] = [
    {
      id: "pay",
      isActive: true,
      type: "income",
      name: "Paycheck",
      amount: 1612.45,
      category: "Salary",
      everyDays: 14,
      startDate: noon(2025, 0, 3),
    },
    {
      id: "rent",
      isActive: true,
      type: "expense",
      name: "Rent",
      amount: 1450,
      category: "Rent",
      frequency: "monthly",
      autoPay: true,
      paymentType: "debit",
      startDate: noon(2025, 0, 1),
      // The rent went up in 2026.
      monthOverrides: Object.fromEntries(
        Array.from({ length: 12 }, (_, month) => [
          `2026-${String(month + 1).padStart(2, "0")}`,
          { amount: 1525 },
        ])
      ),
    },
    {
      // Paid by hand: only the months someone ticked count.
      id: "power",
      isActive: true,
      type: "expense",
      name: "Electricity",
      amount: 90,
      category: "Utilities",
      frequency: "monthly",
      startDate: noon(2025, 0, 15),
    },
    {
      id: "insurance",
      isActive: true,
      type: "expense",
      name: "Car insurance",
      amount: 640,
      category: "Insurance",
      frequency: "yearly",
      autoPay: true,
      paymentType: "credit",
      startDate: noon(2025, 1, 10),
    },
    {
      id: "gym",
      isActive: true,
      type: "expense",
      name: "Gym",
      amount: 35.99,
      category: "Health",
      frequency: "monthly",
      autoPay: true,
      startDate: noon(2025, 0, 5),
      endDate: noon(2025, 5, 5),
    },
    {
      id: "stopped",
      isActive: false,
      type: "expense",
      name: "Old streaming plan",
      amount: 12,
      category: "Entertainment",
      frequency: "monthly",
      autoPay: true,
      startDate: noon(2025, 0, 1),
    },
  ];

  // Electricity: paid every month of 2025 except August and December, and
  // in 2026 through October. November 2026 is still unpaid, December's is
  // not due yet.
  for (let month = 0; month < 12; month++) {
    if (month !== 7 && month !== 11) {
      add("expense", 82 + month * 1.25, noon(2025, month, 16), "Electricity", "Utilities", {
        recurringTransactionId: "power",
      });
    }
    if (month < 10) {
      add("expense", 88.4 + month, noon(2026, month, 15), "Electricity", "Utilities", {
        recurringTransactionId: "power",
      });
    }
  }

  // Everyday spending, steady enough to be checked by hand.
  for (const year of [2025, 2026]) {
    for (let month = 0; month < 12; month++) {
      for (const day of [4, 11, 18, 25]) {
        const date = noon(year, month, day);
        if (date > SAMPLE_NOW) continue;
        add("expense", 70 + ((month * 7 + day * 3) % 40) + 0.01 * day, date, "Groceries", "Food", {
          paymentType: day % 2 ? "credit" : "debit",
        });
      }
      const fuel = noon(year, month, 9);
      if (fuel <= SAMPLE_NOW) add("expense", 45.5, fuel, "Fuel", "Transport");
    }
  }

  // Refunds and other income.
  add("income", 129.99, noon(2025, 3, 22), "Refund: headphones", "Refund");
  add("income", 18.5, noon(2026, 1, 3), "Refund: train delay", "Refund");
  add("income", 400, noon(2025, 8, 12), "Side job", "Freelance");
  add("income", 650, noon(2026, 5, 30), "Side job", "Freelance");

  // Balance corrections: money that had gone untracked, and money found.
  add("expense", 150, noon(2025, 6, 20), "Spending not tracked", "Other Expenses", {
    isAdjustment: true,
  });
  add("income", 80, noon(2026, 3, 6), "Balance correction", "Other Income", {
    isAdjustment: true,
  });

  // Text a spreadsheet must not act on.
  AWKWARD_TEXT.forEach((text, index) =>
    add("expense", 10 + index, noon(2026, 8, 1 + index), text, "Shopping", {
      note: index === 0 ? "=HYPERLINK(\"http://example.com\",\"click\")" : undefined,
    })
  );

  // Planned, not yet happened: none of this belongs in the file.
  add("expense", 999, noon(2026, 11, 20), "Holiday flights", "Travel");
  add("income", 5000, noon(2027, 0, 5), "Bonus", "Salary");

  return { transactions, recurring };
};
