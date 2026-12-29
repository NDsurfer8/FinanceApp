export type RootStackParamList = {
  MainTabs: undefined;
  AddTransaction:
    | {
        type?: "income" | "expense";
        selectedMonth?: number;
        editMode?: boolean;
        transaction?: any;
      }
    | undefined;
  QuickAdd:
    | {
        selectedMonth?: number;
        start?: "camera";
        /** From the Apple Pay shortcut: the purchase to check. */
        src?: "applepay";
        text?: string;
        pay?: string;
        mk?: string;
        /** The day it was bought ("YYYY-MM-DD"). */
        day?: string;
      }
    | undefined;
  CatchUp: undefined;
  Afford: { instant?: boolean } | undefined;
  HowToday: undefined;
  Setup: undefined;
  Card: undefined;
  /** The month (year * 12 + month) the saving is changed from. */
  SavingsGoal: { month?: number } | undefined;
  Savings: undefined;
  MoveToSavings: { amount?: number; mode?: "in" | "out"; editId?: string; max?: number; suggest?: number } | undefined;
  CategoryLimit: { categoryId?: string; name?: string } | undefined;
  Year: undefined;
  Calendar: undefined;
  Settings: undefined;
  EditProfile: undefined;
  NotificationSettings: undefined;
  PrivacySecurity: { startDelete?: boolean } | undefined;
  ManageAccount: undefined;
  ShareBudget: undefined;
  /** "join": from Join on sharing; "subscribed": just bought as a guest. Both return there after. */
  CreateAccount: { reason?: "join" | "subscribed" | "share" } | undefined;
  SignIn: undefined;
  ResetPassword: undefined;
  About: undefined;
  /** reconnect: a time, from the shortcut's link when it lost its key. */
  ApplePay: { reconnect?: number } | undefined;
  HelpSupport: undefined;
  PrivacyPolicy: undefined;
  TermsOfService: undefined;
};

export type BottomTabParamList = {
  /** Today: what can be spent today. Named Budget so links into it last. */
  Budget: undefined;
  /** Spent: where the money went. */
  Expenses: undefined;
  /** Plan: pay, bills and savings. */
  Plan: undefined;
};
