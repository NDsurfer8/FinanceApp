import React from "react";
import { AuthForm } from "./AuthForm";

interface LoginScreenProps {
  onLogin: () => void;
  onSignUp: () => void;
  onForgotPassword: () => void;
  /** Shown as a way out when the screen is opened from inside the app. */
  onClose?: () => void;
  /** Lets someone skip signing in and use the app without an account. */
  onGuest?: () => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onLogin,
  onSignUp,
  onForgotPassword,
  onClose,
  onGuest,
}) => (
  <AuthForm
    mode="signin"
    onDone={onLogin}
    onForgotPassword={onForgotPassword}
    onClose={onClose}
    onGuest={onGuest}
  />
);
