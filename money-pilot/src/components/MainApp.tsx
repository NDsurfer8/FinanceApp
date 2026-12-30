import { readLinkQuery } from "../utils/linkQuery";
import { rootNavigation } from "../utils/rootNavigation";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  AppState,
  AppStateStatus,
  Linking,
  Platform,
  StyleSheet,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  StackActions,
  useNavigation,
} from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeBottomTabNavigator } from "@react-navigation/bottom-tabs/unstable";
import {
  createNativeStackNavigator,
  NativeStackNavigationOptions,
} from "@react-navigation/native-stack";
import { Ionicons } from "@expo/vector-icons";
import * as Font from "expo-font";
import * as Haptics from "expo-haptics";
import * as NativeSplash from "expo-splash-screen";
import * as SystemUI from "expo-system-ui";
import { StatusBar } from "expo-status-bar";
import { useTranslation } from "react-i18next";
import { fontFamily, fontsToLoad } from "../config/fonts";
import { BottomTabParamList, RootStackParamList } from "../types/navigation";
import { useAuth } from "../hooks/useAuth";
import { notificationService } from "../services/notifications";
import { billReminderService } from "../services/billReminders";
import { budgetReminderService } from "../services/budgetReminders";
import { signOutUser } from "../services/auth";
import { continueAsGuest } from "../services/guest";
import { UserProvider } from "../context/UserContext";
import { DataProvider } from "../contexts/DataContext";
import * as Notifications from "expo-notifications";
import { useCheckInSchedule } from "../hooks/useCheckInSchedule";
import { useRemindersFollowBudget } from "../hooks/useRemindersFollowBudget";
import { clearTodayWidget } from "../hooks/useTodayWidget";
import { useApplePayInbox } from "../hooks/useApplePayInbox";
import { clearPhoneSettings } from "../services/applePayInboxNative";
import { SubscriptionProvider } from "../contexts/SubscriptionContext";
import { useTheme } from "../contexts/ThemeContext";
import { SelectedMonthProvider } from "../contexts/SelectedMonthContext";
import { LanguageProvider } from "../contexts/LanguageContext";
import { CurrencyProvider } from "../contexts/CurrencyContext";
import { BudgetCurrencyLink } from "./BudgetCurrencyLink";
import { ImportLinker } from "./ImportLinker";
import { TickConflictAsker } from "./TickConflictAsker";
import { SameDayAsker } from "./SameDayAsker";
import { ScreenSkeleton } from "./ui/Skeleton";
import { DataPreloader } from "./DataPreloader";
import { useBiometricAuth } from "../hooks/useBiometricAuth";
import { CatchUpScreen } from "../screens/CatchUpScreen";
import { AffordScreen } from "../screens/AffordScreen";
import { HowTodayScreen } from "../screens/HowTodayScreen";
import { SetupScreen } from "../screens/SetupScreen";
import { SavingsScreen } from "../screens/SavingsScreen";
import { MoveToSavingsScreen } from "../screens/MoveToSavingsScreen";
import { CardScreen } from "../screens/CardScreen";
import { ManageAccountScreen } from "../screens/ManageAccountScreen";
import { ShareBudgetScreen } from "../screens/ShareBudgetScreen";
import { SavingsGoalScreen } from "../screens/SavingsGoalScreen";
import { ToastHost } from "./Toast";
import { YearScreen } from "../screens/YearScreen";
import { CalendarScreen } from "../screens/CalendarScreen";
import { BiometricAuthOverlay } from "./BiometricAuthOverlay";
import { HeaderButton } from "./ui/HeaderButton";
import {
  TodayScreen,
  PlanScreen,
  ExpensesScreen,
  QuickAddScreen,
  CategoryLimitScreen,
  SettingsScreen,
  IntroSliderScreen,
  LoginScreen,
  SignUpScreen,
  AddTransactionScreen,
  EditProfileScreen,
  NotificationSettingsScreen,
  PrivacySecurityScreen,
  AboutScreen,
  ApplePayScreen,
  HelpSupportScreen,
  ForgotPasswordScreen,
  PrivacyPolicyScreen,
  TermsOfServiceScreen,
} from "../screens";

// The native launch screen is the only loading screen. It stays up until
// the fonts are ready and it is known whether someone is signed in; data
// still on its way after that is shown as shimmering placeholders.
NativeSplash.preventAutoHideAsync().catch(() => {});

const Stack = createNativeStackNavigator<RootStackParamList>();
const TabStack = createNativeStackNavigator();
const SheetStack = createNativeStackNavigator();
// iOS gets the system tab bar (floating glass on iOS 26). Android keeps the
// JS tab bar, which can draw its icons from the icon font.
const NativeTab = createNativeBottomTabNavigator<BottomTabParamList>();
const JsTab = createBottomTabNavigator<BottomTabParamList>();

const IS_IOS = Platform.OS === "ios";

type AuthScreen = "intro" | "login" | "signup" | "forgot-password";

export const MainApp: React.FC = () => {
  const { user, loading: authLoading, isAuthenticated } = useAuth();
  const { isDark, colors } = useTheme();
  const {
    isBiometricEnabled,
    isAutoLockEnabled,
    isBiometricAuthenticated,
    setBiometricAuthenticated,
  } = useBiometricAuth();

  const [isReady, setIsReady] = useState(false);
  // Sign-in has taken unusually long: stop holding the launch screen.
  const [waitedLong, setWaitedLong] = useState(false);
  const [authScreen, setAuthScreen] = useState<AuthScreen>("login");
  const [showBiometricOverlay, setShowBiometricOverlay] = useState(false);

  // Locked = the app went to the background with auto-lock on.
  const isLocked = useRef(false);
  // Set right after a manual sign-in so it is not followed by a Face ID prompt.
  const justLoggedIn = useRef(false);
  const wasSignedOut = useRef(false);

  // Fonts + the first-launch check are the only things that block first paint.
  useEffect(() => {
    let cancelled = false;

    const prepare = async () => {
      try {
        const [, hasSeenIntro] = await Promise.all([
          Font.loadAsync(fontsToLoad),
          AsyncStorage.getItem("hasSeenIntro"),
        ]);
        if (!cancelled && !hasSeenIntro) {
          setAuthScreen("intro");
        }
      } catch (error) {
        console.error("Error initializing app:", error);
      } finally {
        if (!cancelled) setIsReady(true);
      }
    };

    prepare();

    // Never leave the user stuck on the splash screen.
    const fallback = setTimeout(() => {
      setIsReady(true);
      setWaitedLong(true);
    }, 8000);

    return () => {
      cancelled = true;
      clearTimeout(fallback);
    };
  }, []);

  const appIsVisible = isReady && !authLoading;

  // The launch screen comes down once there is a real screen to show.
  useEffect(() => {
    if (appIsVisible || waitedLong) {
      NativeSplash.hideAsync().catch(() => {});
    }
  }, [appIsVisible, waitedLong]);

  // Paint the native window behind the app in the theme colour so screen
  // transitions and the keyboard never flash white.
  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.backdrop).catch(() => {});
  }, [colors.backdrop]);

  // Notification listeners + badge reset. Runs in the background and never
  // delays the UI.
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    let unmounted = false;

    (async () => {
      try {
        await notificationService.loadPersistedBadgeCount();
        await notificationService.clearBadge();
      } catch (error) {
        console.error("Error resetting notification badge:", error);
      }
      if (unmounted) return;
      cleanup = notificationService.setupNotificationListeners(
        () => {},
        () => {}
      );
    })();

    return () => {
      unmounted = true;
      cleanup?.();
    };
  }, []);

  // Reminders that depend on the signed-in user.
  useEffect(() => {
    const uid = user?.uid;
    if (!uid) return;

    (async () => {
      try {
        const billRemindersEnabled = await AsyncStorage.getItem(
          "notification_bill-reminders"
        );
        if (billRemindersEnabled === "true") {
          await billReminderService.scheduleAllBillReminders(uid);
        }
      } catch (error) {
        console.error("Error setting up bill reminders:", error);
      }

      try {
        const [{ getUserBudgetCategories }, { checkNotificationPermission }] =
          await Promise.all([
            import("../services/userData"),
            import("../services/budgetReminders"),
          ]);
        const [budgetCategories, budgetRemindersEnabled] = await Promise.all([
          getUserBudgetCategories(uid),
          checkNotificationPermission("budget-reminders"),
        ]);
        if (budgetCategories?.length > 0 && budgetRemindersEnabled) {
          await budgetReminderService.scheduleWeeklyBudgetCheck();
        }
      } catch (error) {
        console.error("Error scheduling weekly budget check:", error);
      }
    })();
  }, [user?.uid]);

  // Track sign-in transitions so a fresh login is not immediately followed
  // by a biometric prompt.
  useEffect(() => {
    if (authLoading) return;

    if (!isAuthenticated) {
      wasSignedOut.current = true;
      isLocked.current = false;
      setShowBiometricOverlay(false);
      return;
    }

    if (wasSignedOut.current) {
      wasSignedOut.current = false;
      justLoggedIn.current = true;
      const timer = setTimeout(() => {
        justLoggedIn.current = false;
      }, 3000);
      return () => clearTimeout(timer);
    }
  }, [authLoading, isAuthenticated]);

  // Auto-lock: lock when the app is backgrounded, ask for biometrics as soon
  // as it comes back.
  useEffect(() => {
    const handleAppStateChange = (nextAppState: AppStateStatus) => {
      // Never for a guest (see Privacy & Security): its way out is signing
      // out, which would lose a guest's budget.
      const lockEnabled =
        isBiometricEnabled && isAutoLockEnabled && isAuthenticated && !user?.isAnonymous;

      if (nextAppState === "background") {
        if (lockEnabled && !justLoggedIn.current) {
          isLocked.current = true;
          setBiometricAuthenticated(false);
        }
      } else if (nextAppState === "active") {
        if (lockEnabled && isLocked.current) {
          setShowBiometricOverlay(true);
        }
      }
    };

    const subscription = AppState.addEventListener(
      "change",
      handleAppStateChange
    );
    return () => subscription?.remove();
  }, [
    isBiometricEnabled,
    isAutoLockEnabled,
    isAuthenticated,
    user?.isAnonymous,
    setBiometricAuthenticated,
  ]);

  const { t } = useTranslation();

  // No account is needed to start: the app opens straight into a budget,
  // as a guest. If that cannot be set up (no connection on the very first
  // launch), the sign-in screen is shown, where it can be tried again.
  const startingGuest = useRef(false);
  const startAsGuest = useCallback(async () => {
    if (startingGuest.current) return;
    startingGuest.current = true;
    try {
      await continueAsGuest();
    } catch (error) {
      console.error("Error starting as guest:", error);
      setAuthScreen("login");
      Alert.alert(t("common.error"), t("guest.start_failed"));
    } finally {
      startingGuest.current = false;
    }
  }, [t]);

  const markIntroSeen = useCallback(() => {
    AsyncStorage.setItem("hasSeenIntro", "true").catch((error) =>
      console.error("Error saving intro state:", error)
    );
  }, []);

  const handleIntroComplete = useCallback(() => {
    markIntroSeen();
    startAsGuest();
  }, [markIntroSeen, startAsGuest]);

  const handleIntroSignIn = useCallback(() => {
    markIntroSeen();
    setAuthScreen("login");
  }, [markIntroSeen]);

  const handleSignOut = useCallback(async () => {
    try {
      await signOutUser();
    } catch (error) {
      console.error("Error signing out:", error);
    } finally {
      // Reminders and the widget were written from the budget that has
      // just been left.
      Notifications.cancelAllScheduledNotificationsAsync().catch(() => {});
      clearTodayWidget();
      // The Apple Pay action does nothing until someone signs in again.
      clearPhoneSettings();
      isLocked.current = false;
      setShowBiometricOverlay(false);
      setBiometricAuthenticated(false);
      setAuthScreen("login");
    }
  }, [setBiometricAuthenticated]);

  const unlock = useCallback(() => {
    isLocked.current = false;
    setShowBiometricOverlay(false);
    setBiometricAuthenticated(true);
  }, [setBiometricAuthenticated]);

  const navigationTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: colors.primary,
        background: colors.backdrop,
        card: colors.surface,
        text: colors.text,
        border: colors.border,
      },
    };
  }, [isDark, colors]);

  // Until the fonts are in and sign-in is known, the native launch screen
  // is still up.
  if (!appIsVisible) {
    return waitedLong ? <ScreenSkeleton /> : null;
  }

  const statusBar = <StatusBar style={isDark ? "light" : "dark"} />;

  if (!isAuthenticated) {
    return (
      <>
        {statusBar}
        {authScreen === "intro" ? (
          <IntroSliderScreen
            onDone={handleIntroComplete}
            onSignIn={handleIntroSignIn}
          />
        ) : authScreen === "signup" ? (
          <SignUpScreen
            onSignUp={() => {}}
            onBackToLogin={() => setAuthScreen("login")}
          />
        ) : authScreen === "forgot-password" ? (
          <ForgotPasswordScreen onBack={() => setAuthScreen("login")} />
        ) : (
          <LoginScreen
            onLogin={() => {}}
            onSignUp={() => setAuthScreen("signup")}
            onForgotPassword={() => setAuthScreen("forgot-password")}
            onGuest={startAsGuest}
          />
        )}
      </>
    );
  }

  return (
    <LanguageProvider>
      <CurrencyProvider>
        <UserProvider>
          <SubscriptionProvider>
            <DataProvider>
              <BudgetCurrencyLink />
              <ImportLinker />
              <TickConflictAsker />
              <SameDayAsker />
              <SelectedMonthProvider>
                  {statusBar}
                  <DataPreloader>
                    <NavigationContainer ref={rootNavigation} theme={navigationTheme}>
                      <RootNavigator onLogout={handleSignOut} />
                      <WidgetLinks />
                      <NotificationLinks />
                    </NavigationContainer>
                  </DataPreloader>
                  <ToastHost />
                  <CheckIns />
                  <ApplePayInbox />

                  <BiometricAuthOverlay
                    visible={showBiometricOverlay && !isBiometricAuthenticated}
                    onSuccess={unlock}
                    onCancel={handleSignOut}
                    onSignOut={handleSignOut}
                  />
              </SelectedMonthProvider>
            </DataProvider>
          </SubscriptionProvider>
        </UserProvider>
      </CurrencyProvider>
    </LanguageProvider>
  );
};

/**
 * Native navigation bar shared by every screen: system back button and
 * swipe-back, app fonts, no hairline.
 */
const useHeaderOptions = (): NativeStackNavigationOptions => {
  const { colors, backdropImage } = useTheme();
  return useMemo(
    () => ({
      headerShadowVisible: false,
      // No title in the bar of a pushed screen: the back button and the
      // screen itself are enough. Each screen keeps its `title`, which is
      // what VoiceOver and the back menu use.
      headerTitle: () => null,
      headerTintColor: colors.text,
      headerBackButtonDisplayMode: "minimal",
      headerStyle: { backgroundColor: colors.backdrop },
      headerTitleStyle: { fontFamily: fontFamily.semiBold, color: colors.text },
      // The canvas of every screen. In the Glass theme it is a soft
      // gradient, which the see-through screens and cards sit on.
      contentStyle: {
        backgroundColor: colors.backdrop,
        ...(backdropImage ? ({ backgroundImage: backdropImage } as object) : {}),
      },
    }),
    [colors, backdropImage]
  );
};

/**
 * A sheet with its own steps: the next screen takes the sheet's content
 * in place, with a back arrow, rather than a second sheet sliding up over
 * the first (a sheet over a sheet is not how iPhone apps work). The first screen
 * gets the sheet's parameters and a close button; the others are reached
 * with navigate() from inside it, which looks in this sheet first. The same
 * screens opened from elsewhere are still sheets of their own.
 */
const sheetWithSteps = (
  name: string,
  First: React.ComponentType<any>,
  steps: [string, React.ComponentType<any>][]
) => {
  const Sheet: React.FC<{ route: any }> = ({ route }) => {
    const { t } = useTranslation();
    const headerOptions = useHeaderOptions();
    return (
      <SheetStack.Navigator
        // A sheet's screens keep their titles in the bar. A step changes
        // the sheet's content in place (a quick cross-fade), rather than
        // sliding sideways; the back arrow returns the same way.
        screenOptions={{ ...headerOptions, headerTitle: undefined, animation: "fade", animationDuration: 200 }}
      >
        <SheetStack.Screen
          // Not the sheet's own name: a screen inside one of the same name
          // confuses navigation (and React Navigation warns about it). So
          // "Add again" (a replace to AddTransaction) is done by the stack
          // outside, which swaps the whole sheet for a fresh one.
          name={`${name}Main`}
          component={First}
          initialParams={route.params}
          // Closes the whole sheet: a cross on iPhone; on Android the usual
          // back arrow (first in its own steps, it would have none).
          options={({ navigation }) => ({
            headerLeft: () => (
              <HeaderButton
                icon={IS_IOS ? "close" : "arrow-back"}
                accessibilityLabel={t("common.close")}
                onPress={() => navigation.getParent()?.goBack()}
              />
            ),
          })}
        />
        {steps.map(([stepName, Step]) => (
          <SheetStack.Screen key={stepName} name={stepName} component={Step} />
        ))}
      </SheetStack.Navigator>
    );
  };
  return Sheet;
};

// Quick add and the Add form: a new category, or a category's limit, is a
// step in the sheet. Savings: adding, taking out and the monthly goal.
const QuickAddSheet = sheetWithSteps("QuickAdd", QuickAddScreen, [["CategoryLimit", CategoryLimitScreen]]);
const AddTransactionSheet = sheetWithSteps("AddTransaction", AddTransactionScreen, [
  ["CategoryLimit", CategoryLimitScreen],
]);
const SavingsSheet = sheetWithSteps("Savings", SavingsScreen, [
  ["MoveToSavings", MoveToSavingsScreen],
  ["SavingsGoal", SavingsGoalScreen],
]);

// The link the app was opened with is followed once, not again each time
// the navigator is rebuilt (after signing out and in, say).
let openedWithLinkHandled = false;

/** Keeps the morning notifications in step with the budget. */
const CheckIns: React.FC = () => {
  useCheckInSchedule();
  useRemindersFollowBudget();
  return null;
};

/** Apple Pay purchases kept on the phone are added (hooks/useApplePayInbox). */
const ApplePayInbox: React.FC = () => {
  useApplePayInbox();
  return null;
};

/**
 * Tapping a notification opens the Budget screen: nearly every one of them
 * is about today's money or a bill, and that is where both are. The Apple
 * Pay action's question opens Quick add with the purchase instead, through
 * the same link the first version's shortcut opened (WidgetLinks).
 */
const NotificationLinks: React.FC = () => {
  const navigation = useNavigation<any>();
  const response = Notifications.useLastNotificationResponse();
  const handled = useRef<string | null>(null);
  useEffect(() => {
    const id = response?.notification.request.identifier;
    if (
      !id ||
      handled.current === id ||
      response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER
    ) {
      return;
    }
    handled.current = id;
    if (setupOpen(navigation.getState())) return;
    const data: any = response.notification.request.content.data;
    if (data?.applePay && typeof data.url === "string" && data.url.startsWith("budgetgeek://quick-add?")) {
      Linking.openURL(data.url).catch(() => {});
      return;
    }
    // Back to the tabs already there (closing whatever is open over them),
    // not a second copy of them. Sent as an action: this sits outside the
    // navigators, where the navigation object has no popTo of its own (a
    // call to it crashed the app).
    navigation.dispatch(StackActions.popTo("MainTabs", { screen: "Budget" }));
  }, [response, navigation]);
  return null;
};

/**
 * Setup is open somewhere in the navigation: links from widgets and
 * notifications wait until it is finished (opening Today under it would
 * stack a second Today, which would open setup a second time).
 */
const setupOpen = (state: any): boolean =>
  !!state?.routes?.some((route: any) => route.name === "Setup" || setupOpen(route.state));

/**
 * Follows the shortcuts on the home-screen widget: straight to the camera
 * for a receipt, to Quick add, or to a new expense.
 */
const WidgetLinks: React.FC = () => {
  const navigation = useNavigation<any>();
  useEffect(() => {
    const open = (url?: string | null) => {
      const prefix = "budgetgeek://";
      if (!url || !url.startsWith(prefix)) return;
      if (setupOpen(navigation.getState())) return;
      const [path, query = ""] = url.slice(prefix.length).split("?");
      // Whatever is open (a sheet, Settings) is closed first, so a link
      // always opens a fresh screen over the tabs: never a second copy of
      // the tabs, nor an old form inside an open sheet. Sent as an action:
      // this sits outside the navigators, where the navigation object has
      // no popTo of its own (a call to it crashed the app).
      navigation.dispatch(StackActions.popTo("MainTabs"));
      if (path === "quick-add") {
        // Its query: camera=1 from the widget; from the Apple Pay shortcut,
        // the purchase to check (see services/applePay).
        const params = readLinkQuery(query);
        navigation.navigate(
          "QuickAdd",
          params.get("camera") === "1"
            ? { start: "camera", instant: true }
            : params.get("src") === "applepay"
            ? {
                instant: true,
                src: "applepay",
                text: params.get("text") ?? "",
                pay: params.get("pay") ?? undefined,
                mk: params.get("mk") ?? undefined,
                day: params.get("day") ?? undefined,
              }
            : { instant: true }
        );
      } else if (path === "apple-pay") {
        // From the shortcut when it lost its key: open Apple Pay and connect
        // again there (unless tracking was turned off).
        const params = readLinkQuery(query);
        navigation.navigate(
          "ApplePay",
          params.get("reconnect") === "1" ? { reconnect: Date.now() } : undefined
        );
      } else if (path === "afford") {
        navigation.navigate("Afford", { instant: true });
      } else if (path === "today") {
        // The Lock Screen widgets open Today.
        navigation.dispatch(StackActions.popTo("MainTabs", { screen: "Budget" }));
      } else if (path === "add-expense") {
        navigation.navigate("AddTransaction", {
          type: "expense",
          instant: true,
        });
      }
    };
    if (!openedWithLinkHandled) {
      openedWithLinkHandled = true;
      Linking.getInitialURL()
        .then(open)
        .catch(() => {});
    }
    const subscription = Linking.addEventListener("url", (event) =>
      open(event.url)
    );
    return () => subscription.remove();
  }, [navigation]);
  return null;
};

const RootNavigator: React.FC<{ onLogout: () => void }> = ({ onLogout }) => {
  const { t } = useTranslation();
  const headerOptions = useHeaderOptions();

  return (
    <Stack.Navigator initialRouteName="MainTabs" screenOptions={headerOptions}>
      <Stack.Screen
        name="MainTabs"
        component={MainTabs}
        options={{ headerShown: false }}
      />

      {/* Data entry slides up as a sheet over the current tab. */}
      <Stack.Group
        screenOptions={({ navigation, route }) => ({
          presentation: "modal",
          // Opened from the widget: already there when the app appears,
          // with no slide up to wait for.
          animation: (route.params as { instant?: boolean } | undefined)
            ?.instant
            ? "none"
            : undefined,
          // A sheet keeps its title: it is what says "expense" or "income".
          headerTitle: undefined,
          headerLeft: IS_IOS
            ? () => (
                <HeaderButton
                  icon="close"
                  accessibilityLabel={t("common.close")}
                  onPress={() => navigation.goBack()}
                />
              )
            : undefined,
        })}
      >
        {/* These three have steps inside (see sheetWithSteps): the bar is
            the inner one's. */}
        <Stack.Screen name="QuickAdd" component={QuickAddSheet} options={{ headerShown: false }} />
        <Stack.Screen name="AddTransaction" component={AddTransactionSheet} options={{ headerShown: false }} />
        <Stack.Screen name="CategoryLimit" component={CategoryLimitScreen} />
        <Stack.Screen name="CatchUp" component={CatchUpScreen} />
        <Stack.Screen name="Afford" component={AffordScreen} />
        <Stack.Screen name="HowToday" component={HowTodayScreen} />
        <Stack.Screen name="Savings" component={SavingsSheet} options={{ headerShown: false }} />
        <Stack.Screen name="MoveToSavings" component={MoveToSavingsScreen} />
        <Stack.Screen name="Card" component={CardScreen} />
        <Stack.Screen name="SavingsGoal" component={SavingsGoalScreen} />
      </Stack.Group>

      {/* Getting started, as slides, ending on the first daily number.
          Closed only by finishing it. */}
      <Stack.Group
        screenOptions={{ presentation: "fullScreenModal", headerShown: false, gestureEnabled: false }}
      >
        <Stack.Screen name="Setup" component={SetupScreen} />
      </Stack.Group>

      {/* For a guest: creating an account, or signing in to one they
          already have, without leaving the app. */}
      <Stack.Group
        screenOptions={{ presentation: "modal", headerShown: false }}
      >
        <Stack.Screen name="CreateAccount">
          {({ navigation, route }) => (
            <SignUpScreen
              // Reached from "Join" on the sharing screen: say why an
              // account is needed, and return there so the join carries on.
              heading={
                (route.params as any)?.reason === "join"
                  ? t("share.account_to_join_title")
                  : undefined
              }
              note={
                (route.params as any)?.reason === "join"
                  ? t("share.account_to_join")
                  : undefined
              }
              onSignUp={() =>
                // Back where they were (the join carries on; what was being
                // added after subscribing is still there).
                (route.params as any)?.reason
                  ? navigation.goBack()
                  : navigation.popToTop()
              }
              onBackToLogin={() => navigation.goBack()}
              onSignIn={() => navigation.replace("SignIn")}
              closeIcon="close"
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="SignIn">
          {({ navigation }) => (
            <LoginScreen
              onLogin={() => navigation.popToTop()}
              onSignUp={() => navigation.replace("CreateAccount")}
              onForgotPassword={() => navigation.navigate("ResetPassword")}
              onClose={() => navigation.goBack()}
            />
          )}
        </Stack.Screen>
        <Stack.Screen name="ResetPassword">
          {({ navigation }) => (
            <ForgotPasswordScreen onBack={() => navigation.goBack()} />
          )}
        </Stack.Screen>
      </Stack.Group>

      <Stack.Screen name="Year" component={YearScreen} />
      <Stack.Screen name="Calendar" component={CalendarScreen} />
      <Stack.Screen
        name="Settings"
        options={{ title: t("navigation.settings") }}
      >
        {({ navigation }) => (
          <SettingsScreen onLogout={onLogout} navigation={navigation} />
        )}
      </Stack.Screen>
      <Stack.Screen name="ShareBudget" component={ShareBudgetScreen} />
      <Stack.Screen name="ManageAccount">
        {({ navigation }) => (
          <ManageAccountScreen onLogout={onLogout} navigation={navigation} />
        )}
      </Stack.Screen>
      <Stack.Screen name="EditProfile" component={EditProfileScreen} />
      <Stack.Screen
        name="NotificationSettings"
        component={NotificationSettingsScreen}
      />
      <Stack.Screen name="PrivacySecurity" component={PrivacySecurityScreen} />
      <Stack.Screen name="About" component={AboutScreen} />
      <Stack.Screen name="ApplePay" component={ApplePayScreen} />
      <Stack.Screen name="HelpSupport" component={HelpSupportScreen} />
      <Stack.Screen name="PrivacyPolicy" component={PrivacyPolicyScreen} />
      <Stack.Screen name="TermsOfService" component={TermsOfServiceScreen} />
    </Stack.Navigator>
  );
};

/**
 * The tabs have no navigation bar: the month title, month arrows and the
 * settings gear are drawn by the screen itself (see MonthSwitcher). Each tab
 * is still a one-screen native stack so content insets behave natively.
 */
const makeTab = (
  name: keyof BottomTabParamList,
  Screen: React.ComponentType<any>
) => {
  const TabRoot: React.FC = () => {
    const headerOptions = useHeaderOptions();
    return (
      <TabStack.Navigator
        screenOptions={{ ...headerOptions, headerShown: false }}
      >
        <TabStack.Screen name={`${name}Home`} component={Screen} />
      </TabStack.Navigator>
    );
  };
  return TabRoot;
};

// Three tabs, one question each: what can I spend today, where did my
// money go, and what comes in and goes out.
const BudgetTab = makeTab("Budget", TodayScreen);
const ExpensesTab = makeTab("Expenses", ExpensesScreen);
const PlanTab = makeTab("Plan", PlanScreen);

const MainTabs: React.FC = () => {
  const { colors } = useTheme();
  const { t } = useTranslation();

  if (IS_IOS) {
    return (
      <NativeTab.Navigator
        screenOptions={{
          headerShown: false,
          lazy: false,
          tabBarActiveTintColor: colors.tabBarActive,
          tabBarLabelStyle: { fontFamily: fontFamily.semiBold },
        }}
      >
        <NativeTab.Screen
          name="Budget"
          component={BudgetTab}
          options={{
            title: t("navigation.today"),
            tabBarIcon: ({ focused }) => ({
              type: "sfSymbol",
              name: focused ? "sun.max.fill" : "sun.max",
            }),
          }}
        />
        <NativeTab.Screen
          name="Expenses"
          component={ExpensesTab}
          options={{
            title: t("budget.spent"),
            tabBarIcon: ({ focused }) => ({
              type: "sfSymbol",
              name: focused ? "creditcard.fill" : "creditcard",
            }),
          }}
        />
        <NativeTab.Screen
          name="Plan"
          component={PlanTab}
          options={{
            title: t("navigation.plan"),
            tabBarIcon: ({ focused }) => ({
              type: "sfSymbol",
              name: focused ? "list.bullet.rectangle.fill" : "list.bullet.rectangle",
            }),
          }}
        />
      </NativeTab.Navigator>
    );
  }

  return (
    <JsTab.Navigator
      screenListeners={{
        tabPress: () => {
          Haptics.selectionAsync().catch(() => {});
        },
      }}
      screenOptions={{
        headerShown: false,
        lazy: false,
        tabBarActiveTintColor: colors.tabBarActive,
        tabBarInactiveTintColor: colors.tabBarInactive,
        tabBarHideOnKeyboard: true,
        tabBarLabelStyle: { fontFamily: fontFamily.semiBold, fontSize: 12 },
        tabBarStyle: {
          backgroundColor: colors.tabBar,
          borderTopColor: colors.border,
          borderTopWidth: StyleSheet.hairlineWidth,
          elevation: 0,
        },
        sceneStyle: { backgroundColor: colors.backdrop },
      }}
    >
      <JsTab.Screen
        name="Budget"
        component={BudgetTab}
        options={{
          title: t("navigation.today"),
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? "sunny" : "sunny-outline"}
              color={color}
              size={size}
            />
          ),
        }}
      />
      <JsTab.Screen
        name="Expenses"
        component={ExpensesTab}
        options={{
          title: t("budget.spent"),
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? "card" : "card-outline"}
              color={color}
              size={size}
            />
          ),
        }}
      />
      <JsTab.Screen
        name="Plan"
        component={PlanTab}
        options={{
          title: t("navigation.plan"),
          tabBarIcon: ({ color, size, focused }) => (
            <Ionicons
              name={focused ? "list" : "list-outline"}
              color={color}
              size={size}
            />
          ),
        }}
      />
    </JsTab.Navigator>
  );
};
