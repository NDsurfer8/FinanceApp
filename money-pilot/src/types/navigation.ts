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
  QuickAdd: { selectedMonth?: number; start?: "camera" } | undefined;
  CatchUp: undefined;
  Afford: { instant?: boolean } | undefined;
  Card: undefined;
  /** The month (year * 12 + month) the saving is changed from. */
  SavingsGoal: { month?: number } | undefined;
  CategoryLimit: { categoryId?: string; name?: string } | undefined;
  Year: undefined;
  Calendar: undefined;
  Settings: undefined;
  EditProfile: undefined;
  NotificationSettings: undefined;
  PrivacySecurity: { startDelete?: boolean } | undefined;
  ManageAccount: undefined;
  ShareBudget: undefined;
  CreateAccount: { reason?: "join" } | undefined;
  SignIn: undefined;
  ResetPassword: undefined;
  About: undefined;
  HelpSupport: undefined;
  PrivacyPolicy: undefined;
  TermsOfService: undefined;
};

export type BottomTabParamList = {
  Budget: undefined;
  Expenses: undefined;
};
