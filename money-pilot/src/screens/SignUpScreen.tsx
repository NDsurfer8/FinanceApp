import React from "react";
import { AuthForm } from "./AuthForm";

interface SignUpScreenProps {
  onSignUp: () => void;
  onBackToLogin: () => void;
  /** Where "Already have an account? Sign in" goes, if not back. */
  onSignIn?: () => void;
  closeIcon?: "close" | "chevron-back";
}

export const SignUpScreen: React.FC<SignUpScreenProps> = ({
  onSignUp,
  onBackToLogin,
  onSignIn,
  closeIcon = "chevron-back",
}) => (
  <AuthForm
    mode="signup"
    onDone={onSignUp}
    onClose={onBackToLogin}
    closeIcon={closeIcon}
  />
);
