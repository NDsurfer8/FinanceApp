import React, { useState, useRef, useEffect, useMemo } from "react";
import {
  View,
  TouchableOpacity,
  StyleSheet,
  Platform,
  Alert,
  ScrollView,
  Modal,
} from "react-native";
import { Image } from "expo-image";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import { SafeAreaView } from "react-native-safe-area-context";
import { Text, TextInput } from "../components/ui/Text";
import { Ionicons } from "@expo/vector-icons";
import { fontFamily } from "../config/fonts";
import { signIn, validateEmail, signInWithApple } from "../services/auth";
import { confirmLeaveGuest, GUEST_KEPT, isGuest } from "../services/guest";
import * as AppleAuthentication from "expo-apple-authentication";
import Constants from "expo-constants";
import { useTranslation } from "../hooks/useTranslation";
import { LanguageAwareText } from "../components/LanguageAwareText";
import { LegalModal } from "../components/LegalContent";
import { useTheme, type ThemeColors } from "../contexts/ThemeContext";

interface LoginScreenProps {
  onLogin: () => void;
  onSignUp: () => void;
  onForgotPassword: () => void;
  /** Shown as a way out when the screen is opened from inside the app. */
  onClose?: () => void;
  /** Lets someone skip signing in and use the app as a guest. */
  onGuest?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onLogin,
  onSignUp,
  onForgotPassword,
  onClose,
  onGuest,
}) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => makeStyles(colors), [colors]);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isAppleAuthAvailable, setIsAppleAuthAvailable] = useState(false);
  const [showLegalModal, setShowLegalModal] = useState(false);
  const [legalModalType, setLegalModalType] = useState<"privacy" | "terms">(
    "privacy"
  );
  const isExpoGo = Constants.appOwnership === "expo";
  const { t } = useTranslation();

  // Refs for input focus management
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  // Check Apple Authentication availability
  useEffect(() => {
    const checkAvailability = async () => {
      const isAvailable = await AppleAuthentication.isAvailableAsync();
      setIsAppleAuthAvailable(isAvailable);
    };

    checkAvailability();
  }, []);

  const handleLogin = async () => {
    if (!email || !password) {
      Alert.alert(t("common.error"), t("auth.fill_all_fields"));
      return;
    }

    if (!validateEmail(email)) {
      Alert.alert(t("common.error"), t("auth.invalid_email"));
      return;
    }

    // Signing in to another account leaves the guest budget behind.
    if (isGuest() && !(await confirmLeaveGuest())) return;

    setIsLoading(true);

    try {
      await signIn(email, password);
      onLogin();
    } catch (error: any) {
      console.error("Login error:", error);
      const errorMessage = error.message || t("auth.login_error");
      Alert.alert(t("auth.login_failed"), errorMessage);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAppleLogin = async () => {
    setIsLoading(true);
    try {
      await signInWithApple();
      onLogin();
    } catch (error: any) {
      if (error?.code === GUEST_KEPT) return;
      console.error("Apple login error:", error);
      const errorMessage = error.message || t("auth.apple_signin_error");
      Alert.alert(t("auth.apple_signin_failed"), errorMessage);
    } finally {
      setIsLoading(false);
    }
  };

  const handleForgotPassword = () => {
    onForgotPassword();
  };

  // Functions to open Terms of Service and Privacy Policy
  const openTermsOfService = () => {
    setLegalModalType("terms");
    setShowLegalModal(true);
  };

  const openPrivacyPolicy = () => {
    setLegalModalType("privacy");
    setShowLegalModal(true);
  };

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.keyboardView}
        keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 20}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* Header */}
          <View style={styles.header}>
            {!!onClose && (
              <TouchableOpacity
                onPress={onClose}
                hitSlop={12}
                accessibilityRole="button"
                accessibilityLabel={t("common.cancel")}
                style={{ alignSelf: "flex-start", marginBottom: 12 }}
              >
                <Ionicons name="close" size={26} color={colors.textTertiary} />
              </TouchableOpacity>
            )}
            <View style={styles.logoContainer}>
              <Image
                source={require("../../assets/ios/icon-1024.png")}
                style={styles.logo}
                contentFit="contain"
              />
            </View>
            <Text style={styles.title}>VectorFi</Text>
            <Text style={styles.subtitle}>{t("auth.app_tagline")}</Text>
          </View>

          {/* Login Form */}
          <View style={styles.form}>
            <View style={styles.inputContainer}>
              <Ionicons
                name="mail"
                size={20}
                color={colors.textTertiary}
                style={styles.inputIcon}
              />
              <TextInput
                style={styles.input}
                placeholder={t("auth.email")}
                placeholderTextColor={colors.textTertiary}
                value={email}
                onChangeText={setEmail}
                keyboardType="email-address"
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                textContentType="none"
                returnKeyType="next"
                blurOnSubmit={false}
                onSubmitEditing={() => passwordRef.current?.focus()}
              />
            </View>

            <View style={styles.inputContainer}>
              <Ionicons
                name="lock-closed"
                size={20}
                color={colors.textTertiary}
                style={styles.inputIcon}
              />
              <TextInput
                ref={passwordRef}
                style={styles.input}
                placeholder={t("auth.password")}
                placeholderTextColor={colors.textTertiary}
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
                autoCorrect={false}
                autoComplete="off"
                returnKeyType="done"
                blurOnSubmit={true}
                onSubmitEditing={handleLogin}
                spellCheck={false}
              />
              <TouchableOpacity
                onPress={() => setShowPassword(!showPassword)}
                style={styles.eyeIcon}
              >
                <Ionicons
                  name={showPassword ? "eye-off" : "eye"}
                  size={20}
                  color={colors.textTertiary}
                />
              </TouchableOpacity>
            </View>

            <TouchableOpacity
              style={styles.forgotPassword}
              onPress={handleForgotPassword}
              disabled={isLoading}
            >
              <Text style={styles.forgotPasswordText}>
                {t("auth.forgot_password")}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.loginButton,
                isLoading && styles.loginButtonDisabled,
              ]}
              onPress={handleLogin}
              disabled={isLoading}
            >
              {isLoading ? (
                <Text style={styles.loginButtonText}>
                  {t("auth.signing_in")}
                </Text>
              ) : (
                <Text style={styles.loginButtonText}>{t("auth.sign_in")}</Text>
              )}
            </TouchableOpacity>

            {/* Divider */}
            <View style={styles.divider}>
              <View style={styles.dividerLine} />
              <Text style={styles.dividerText}>{t("auth.or")}</Text>
              <View style={styles.dividerLine} />
            </View>

            {/* Social Login */}
            <View style={styles.socialButtons}>
              {isAppleAuthAvailable && (
                <AppleAuthentication.AppleAuthenticationButton
                  buttonType={
                    AppleAuthentication.AppleAuthenticationButtonType.CONTINUE
                  }
                  buttonStyle={
                    isDark
                      ? AppleAuthentication.AppleAuthenticationButtonStyle.WHITE
                      : AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
                  }
                  cornerRadius={12}
                  style={styles.appleButton}
                  onPress={handleAppleLogin}
                />
              )}
            </View>

            {/* Expo Go Notice */}
            {isExpoGo && Platform.OS === "ios" && (
              <View style={styles.expoGoNotice}>
                <Text style={styles.expoGoText}>
                  💡 Apple Sign-In requires a development build. Use "npx eas
                  build --profile development --platform ios" to create one.
                </Text>
              </View>
            )}

            {/* Privacy Policy Disclaimer */}
            <View style={styles.disclaimerContainer}>
              <Text style={styles.disclaimerText}>
                {t("auth.by_continuing")}{" "}
                <Text
                  style={styles.disclaimerLink}
                  onPress={openTermsOfService}
                >
                  Terms of Service
                </Text>{" "}
                and{" "}
                <Text style={styles.disclaimerLink} onPress={openPrivacyPolicy}>
                  Privacy Policy
                </Text>
                .
              </Text>
            </View>

            {/* Sign Up Link */}
            <View style={styles.signUpContainer}>
              <Text style={styles.signUpText}>
                {t("auth.dont_have_account")}{" "}
              </Text>
              <TouchableOpacity onPress={onSignUp}>
                <Text style={styles.signUpLink}>{t("auth.sign_up")}</Text>
              </TouchableOpacity>
            </View>

            {/* No account needed to start. */}
            {!!onGuest && (
              <TouchableOpacity
                onPress={onGuest}
                disabled={isLoading}
                accessibilityRole="button"
                style={{ alignSelf: "center", padding: 12, marginTop: 4 }}
              >
                <Text style={styles.signUpLink}>
                  {t("guest.continue_without")}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <LegalModal
        visible={showLegalModal}
        type={legalModalType}
        onClose={() => setShowLegalModal(false)}
      />
    </SafeAreaView>
  );
};

const makeStyles = (colors: ThemeColors) =>
  StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  keyboardView: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingVertical: 40,
    justifyContent: "center",
  },
  header: {
    alignItems: "center",
    marginBottom: 48,
  },
  logoContainer: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: colors.surface,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 16,
  },
  logo: {
    width: 80,
    height: 80,
    borderRadius: 40,
  },
  title: {
    fontFamily: fontFamily.bold,
    fontSize: 36,
    fontWeight: "bold",
    color: colors.text,
    marginBottom: 12,
    textAlign: "center",
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 17,
    color: colors.textSecondary,
    textAlign: "center",
    lineHeight: 24,
    marginBottom: 8,
    fontWeight: "400",
  },
  form: {
    width: "100%",
  },
  inputContainer: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surface,
    borderRadius: 12,
    marginBottom: 16,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: colors.border,
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  inputIcon: {
    marginRight: 12,
  },
  input: {
    flex: 1,
    height: 56,
    fontFamily: fontFamily.regular,
    fontSize: 16,
    color: colors.text,
    paddingVertical: 0,
    paddingHorizontal: 0,
    fontWeight: "400",
  },
  eyeIcon: {
    padding: 8,
  },
  forgotPassword: {
    alignSelf: "flex-end",
    marginBottom: 24,
  },
  forgotPasswordText: {
    fontFamily: fontFamily.semiBold,
    color: colors.primary,
    fontSize: 15,
    fontWeight: "600",
    letterSpacing: 0.2,
  },
  loginButton: {
    backgroundColor: colors.primary,
    borderRadius: 12,
    height: 56,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 24,
    shadowColor: "#10b981",
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  loginButtonDisabled: {
    backgroundColor: colors.textTertiary,
  },
  loginButtonText: {
    fontFamily: fontFamily.semiBold,
    color: "white",
    fontSize: 17,
    fontWeight: "600",
    letterSpacing: 0.3,
  },
  divider: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 24,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: colors.border,
  },
  dividerText: {
    fontFamily: fontFamily.medium,
    marginHorizontal: 20,
    color: colors.textSecondary,
    fontSize: 15,
    fontWeight: "500",
    letterSpacing: 0.2,
  },
  socialButtons: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 32,
  },
  socialButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surface,
    borderRadius: 12,
    height: 56,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 8,
    shadowColor: "#000",
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  socialButtonText: {
    fontSize: 16,
    fontWeight: "600",
    color: colors.text,
    letterSpacing: 0.2,
  },
  appleButton: {
    flex: 1,
    height: 56,
  },
  signUpContainer: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
  },
  signUpText: {
    color: colors.textSecondary,
    fontSize: 15,
    fontWeight: "400",
  },
  signUpLink: {
    color: colors.primary,
    fontSize: 15,
    fontWeight: "600",
    letterSpacing: 0.2,
  },
  disclaimerContainer: {
    marginBottom: 24,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
  },
  disclaimerText: {
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: "center",
    lineHeight: 18,
    fontWeight: "400",
  },
  disclaimerLink: {
    color: colors.primary,
    fontWeight: "600",
  },
  expoGoNotice: {
    backgroundColor: "#fef3c7",
    borderWidth: 1,
    borderColor: "#f59e0b",
    borderRadius: 8,
    padding: 12,
    marginTop: 16,
  },
  expoGoText: {
    fontSize: 12,
    color: "#92400e",
    textAlign: "center",
    lineHeight: 16,
  },
  // Modal styles
});
