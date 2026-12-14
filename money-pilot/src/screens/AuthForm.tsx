import React, { useEffect, useMemo, useRef, useState } from "react";
import { BackHandler, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Image } from "expo-image";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import * as AppleAuthentication from "expo-apple-authentication";
import { useTranslation } from "react-i18next";
import { Text, TextInput } from "../components/ui/Text";
import { PrivacyPolicyContent, TermsOfServiceContent } from "../components/LegalContent";
import { CloseButton, SheetHeader } from "../components/ui/SheetHeader";
import {
  signIn,
  signInWithApple,
  signUp,
  validateEmail,
  validatePassword,
} from "../services/auth";
import {
  agreeToLeaveGuest,
  GUEST_KEPT,
  guestToLeave,
  removeLeftGuest,
} from "../services/guest";
import {
  GOOGLE_CANCELLED,
  isGoogleAvailable,
  signInWithGoogle,
} from "../services/googleAuth";
import { useTheme, type ThemeColors } from "../contexts/ThemeContext";
import { tapFeedback, warningFeedback } from "../utils/feedback";

interface AuthFormProps {
  /** Only changes the heading: the flow is the same either way. */
  mode: "signin" | "signup";
  /** Called once the person is signed in or their account exists. */
  onDone: () => void;
  onForgotPassword?: () => void;
  /** A way out, when there is somewhere to go back to. */
  onClose?: () => void;
  closeIcon?: "close" | "chevron-back";
  /** Lets someone skip signing in and use the app without an account. */
  onGuest?: () => void;
  /** Why the person is being asked, shown in place of the usual line. */
  note?: string;
  /** What they are on their way to, shown in place of the usual heading. */
  heading?: string;
}

/**
 * One way in, the way most apps do it now: there is no separate "sign in"
 * and "sign up" to choose between. The first screen offers Continue with
 * Apple, Continue with email, or skipping the account altogether. With
 * email, a person types an address and a password and presses Continue:
 * if the address is new, that creates the account; if it already has one,
 * it signs in. No name, no second password field, and problems are
 * explained under the form rather than in a pop-up.
 */
export const AuthForm: React.FC<AuthFormProps> = ({
  mode,
  onDone,
  onForgotPassword,
  onClose,
  closeIcon = "close",
  onGuest,
  note,
  heading,
}) => {
  const { colors, isDark } = useTheme();
  const { t } = useTranslation();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const creating = mode === "signup";
  // The choices first; the email form only once it is asked for.
  const [step, setStep] = useState<"choose" | "email">("choose");

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [legal, setLegal] = useState<"privacy" | "terms" | null>(null);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  // Android's back button, while the terms or privacy policy are showing:
  // back to the form, not out of it.
  useEffect(() => {
    if (!legal) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      setLegal(null);
      return true;
    });
    return () => sub.remove();
  }, [legal]);

  useEffect(() => {
    AppleAuthentication.isAvailableAsync()
      .then(setAppleAvailable)
      .catch(() => setAppleAvailable(false));
  }, []);

  const fail = (message: string) => {
    warningFeedback();
    setError(message);
  };

  const submit = async () => {
    if (busy) return;
    const address = email.trim();
    if (!address || !password) return;
    if (!validateEmail(address)) {
      fail(t("auth.invalid_email"));
      return;
    }

    setError("");
    setBusy(true);
    try {
      // A password long enough for a new account: try to create one. An
      // address that already has an account falls through to signing in.
      const longEnough = validatePassword(password).isValid;
      if (longEnough) {
        try {
          await signUp(address, password);
          onDone();
          return;
        } catch (problem: any) {
          const taken = [
            "auth/email-already-in-use",
            "auth/credential-already-in-use",
          ].includes(problem?.code);
          if (!taken) {
            fail(problem?.message || t("auth.signup_error"));
            return;
          }
        }
      }

      // Signing in to an existing account leaves a guest budget behind:
      // asked about only if the guest has entered anything.
      const left = await guestToLeave();
      if (left && !(await agreeToLeaveGuest(left))) return;
      try {
        await signIn(address, password);
        void removeLeftGuest(left);
        onDone();
      } catch (problem: any) {
        console.log("Email sign-in ended:", problem?.code || "unknown");
        fail(t(longEnough ? "auth.wrong_password" : "auth.wrong_or_short"));
      }
    } finally {
      setBusy(false);
    }
  };

  const withApple = async () => {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await signInWithApple(!creating);
      onDone();
    } catch (problem: any) {
      // Backing out of Apple's sheet, or choosing to stay a guest, is not
      // something to report.
      const quiet = [GUEST_KEPT, "auth/canceled"].includes(problem?.code);
      // The code only (never who it is), so a sign-in that ends without a
      // message can still be traced.
      console.log("Apple sign-in ended:", problem?.code || "unknown");
      if (!quiet) fail(problem?.message || t("auth.apple_signin_error"));
    } finally {
      setBusy(false);
    }
  };

  const withGoogle = async () => {
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      await signInWithGoogle();
      onDone();
    } catch (problem: any) {
      const quiet = [GUEST_KEPT, GOOGLE_CANCELLED].includes(problem?.code);
      console.log("Google sign-in ended:", problem?.code || "unknown");
      if (!quiet) {
        console.error("Google sign-in error:", problem);
        fail(t("auth.google_signin_error"));
      }
    } finally {
      setBusy(false);
    }
  };

  const canSubmit = !!email.trim() && !!password && !busy;

  // The terms or the privacy policy take the form's place, with a back
  // arrow, rather than another sheet over this one; what was typed stays.
  if (legal) {
    return (
      <SafeAreaView style={styles.container} edges={["top", "bottom"]}>
        <SheetHeader
          title={legal === "privacy" ? "Privacy Policy" : "Terms of Service"}
          onClose={() => setLegal(null)}
          closeLabel={t("common.back")}
          icon="chevron-back"
        />
        <ScrollView
          contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
        >
          {legal === "privacy" ? <PrivacyPolicyContent /> : <TermsOfServiceContent />}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.top}>
            {(step === "email" || !!onClose) && (
              <CloseButton
                icon={step === "email" ? "chevron-back" : closeIcon}
                accessibilityLabel={t("common.close")}
                onPress={
                  step === "email"
                    ? () => {
                        setError("");
                        setStep("choose");
                      }
                    : onClose || (() => {})
                }
              />
            )}
          </View>

          <Image
            source={require("../../assets/ios/icon-1024.png")}
            style={styles.logo}
            contentFit="contain"
          />
          <Text style={styles.title}>
            {heading ||
              (creating ? t("guest.create_account") : t("auth.welcome_title"))}
          </Text>
          <Text style={styles.subtitle}>
            {note ||
              (creating ? t("guest.create_account_note") : t("auth.app_tagline"))}
          </Text>

          {step === "choose" ? (
            <>
              {/* One tap, nothing to type. */}
              {appleAvailable && (
                <AppleAuthentication.AppleAuthenticationButton
                  buttonType={
                    AppleAuthentication.AppleAuthenticationButtonType.CONTINUE
                  }
                  buttonStyle={
                    isDark
                      ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                      : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
                  }
                  cornerRadius={16}
                  style={styles.apple}
                  onPress={withApple}
                />
              )}
              {isGoogleAvailable() && (
                <Pressable
                  onPress={withGoogle}
                  disabled={busy}
                  accessibilityRole="button"
                  // Google's own rules for this button: its logo in its own
                  // colours, on its light or dark button, never recoloured.
                  style={({ pressed }) => [
                    styles.option,
                    isDark ? styles.googleDark : styles.googleLight,
                    pressed && { opacity: 0.7 },
                  ]}
                >
                  <Image
                    source={require("../../assets/google-g.png")}
                    style={styles.googleLogo}
                    contentFit="contain"
                  />
                  <Text
                    style={[
                      styles.optionText,
                      { color: isDark ? "#e3e3e3" : "#1f1f1f" },
                    ]}
                  >
                    {t("auth.continue_with_google")}
                  </Text>
                </Pressable>
              )}
              <Pressable
                onPress={() => {
                  tapFeedback();
                  setError("");
                  setStep("email");
                }}
                disabled={busy}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.option,
                  pressed && { opacity: 0.7 },
                ]}
              >
                <Ionicons name="mail-outline" size={20} color={colors.text} />
                <Text style={styles.optionText}>
                  {t("auth.continue_with_email")}
                </Text>
              </Pressable>

              {!!error && (
                <Text style={[styles.hint, { color: colors.error }]}>
                  {error}
                </Text>
              )}

              {!!onGuest && (
                <Pressable
                  onPress={onGuest}
                  disabled={busy}
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.link,
                    pressed && { opacity: 0.5 },
                  ]}
                >
                  <Text style={styles.linkText}>
                    {t("guest.continue_without")}
                  </Text>
                </Pressable>
              )}
            </>
          ) : (
            <>
              <View style={styles.card}>
                <TextInput
                  style={[styles.input, styles.inputDivider]}
                  placeholder={t("auth.email")}
                  placeholderTextColor={colors.textTertiary}
                  value={email}
                  onChangeText={(value) => {
                    setEmail(value);
                    if (error) setError("");
                  }}
                  autoFocus
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  textContentType="username"
                  returnKeyType="next"
                  submitBehavior="submit"
                  onSubmitEditing={() => passwordRef.current?.focus()}
                />
                <View style={styles.passwordRow}>
                  <TextInput
                    ref={passwordRef}
                    style={[styles.input, { flex: 1 }]}
                    placeholder={t("auth.password")}
                    placeholderTextColor={colors.textTertiary}
                    value={password}
                    onChangeText={(value) => {
                      setPassword(value);
                      if (error) setError("");
                    }}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    spellCheck={false}
                    autoComplete="password"
                    textContentType="password"
                    returnKeyType="done"
                    onSubmitEditing={submit}
                  />
                  <Pressable
                    onPress={() => {
                      tapFeedback();
                      setShowPassword((value) => !value);
                    }}
                    hitSlop={10}
                    accessibilityRole="button"
                    accessibilityLabel={t("auth.password")}
                    style={styles.eye}
                  >
                    <Ionicons
                      name={showPassword ? "eye-off-outline" : "eye-outline"}
                      size={21}
                      color={colors.textTertiary}
                    />
                  </Pressable>
                </View>
              </View>

              {/* What Continue will do; or what went wrong. */}
              <Text style={[styles.hint, !!error && { color: colors.error }]}>
                {error || t("auth.email_step_hint")}
              </Text>

              <Pressable
                onPress={submit}
                disabled={!canSubmit}
                accessibilityRole="button"
                style={({ pressed }) => [
                  styles.submit,
                  { opacity: !canSubmit ? 0.4 : pressed ? 0.8 : 1 },
                ]}
              >
                <Text style={styles.submitText}>
                  {busy ? t("auth.signing_in") : t("auth.continue")}
                </Text>
              </Pressable>

              {!!onForgotPassword && (
                <Pressable
                  onPress={onForgotPassword}
                  disabled={busy}
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.link,
                    pressed && { opacity: 0.5 },
                  ]}
                >
                  <Text style={styles.linkText}>
                    {t("auth.forgot_password")}
                  </Text>
                </Pressable>
              )}
            </>
          )}

          {/* Two real buttons rather than links inside a sentence: taps on
              text nested in text are unreliable, and these are easier to
              hit. */}
          <View style={styles.legal}>
            <Text style={styles.legalText}>{t("auth.by_continuing")}</Text>
            <View style={styles.legalLinks}>
              <Pressable
                onPress={() => setLegal("terms")}
                hitSlop={10}
                accessibilityRole="link"
                style={({ pressed }) => pressed && { opacity: 0.5 }}
              >
                <Text style={styles.legalLink}>Terms of Service</Text>
              </Pressable>
              <Text style={styles.legalText}>·</Text>
              <Pressable
                onPress={() => setLegal("privacy")}
                hitSlop={10}
                accessibilityRole="link"
                style={({ pressed }) => pressed && { opacity: 0.5 }}
              >
                <Text style={styles.legalLink}>Privacy Policy</Text>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.backdrop },
    content: { flexGrow: 1, paddingHorizontal: 24, paddingBottom: 32 },
    top: { height: 48, justifyContent: "center" },
    logo: {
      width: 64,
      height: 64,
      borderRadius: 16,
      alignSelf: "center",
      marginTop: 8,
    },
    title: {
      fontSize: 28,
      fontWeight: "800",
      color: colors.text,
      textAlign: "center",
      marginTop: 20,
    },
    subtitle: {
      fontSize: 16,
      lineHeight: 22,
      color: colors.textSecondary,
      textAlign: "center",
      marginTop: 8,
      marginBottom: 28,
    },
    apple: { height: 54, alignSelf: "stretch" },
    option: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
      minHeight: 54,
      borderRadius: 16,
      marginTop: 12,
      backgroundColor: colors.surface,
    },
    optionText: { fontSize: 17, fontWeight: "600", color: colors.text },
    // The fills, outlines and text colours Google gives for its button.
    googleLight: {
      backgroundColor: "#ffffff",
      borderWidth: 1,
      borderColor: "#747775",
    },
    googleDark: {
      backgroundColor: "#131314",
      borderWidth: 1,
      borderColor: "#8e918f",
    },
    googleLogo: { width: 20, height: 20 },
    card: {
      backgroundColor: colors.surface,
      borderRadius: 16,
      paddingHorizontal: 16,
    },
    input: {
      minHeight: 54,
      fontSize: 17,
      color: colors.text,
      paddingVertical: 0,
    },
    inputDivider: {
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: colors.border,
    },
    passwordRow: { flexDirection: "row", alignItems: "center" },
    eye: { paddingLeft: 12, paddingVertical: 8 },
    hint: {
      fontSize: 13,
      lineHeight: 18,
      color: colors.textTertiary,
      marginTop: 8,
      marginHorizontal: 4,
    },
    submit: {
      marginTop: 18,
      minHeight: 54,
      borderRadius: 16,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.primary,
    },
    submitText: {
      fontSize: 17,
      fontWeight: "600",
      letterSpacing: 0.2,
      color: colors.buttonText,
    },
    link: { alignSelf: "center", paddingVertical: 10, marginTop: 6 },
    linkText: { fontSize: 15, fontWeight: "600", color: colors.primary },
    muted: { fontSize: 15, color: colors.textSecondary },
    legal: { alignItems: "center", marginTop: "auto", paddingTop: 24 },
    legalText: { fontSize: 13, lineHeight: 18, color: colors.textTertiary },
    legalLinks: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginTop: 4,
    },
    legalLink: {
      fontSize: 13,
      lineHeight: 18,
      fontWeight: "700",
      color: colors.primary,
    },
  });
