import React from "react";
import { AuthForm } from "./AuthForm";

interface SignUpScreenProps {
  onSignUp: () => void;
  onBackToLogin: () => void;
  /** Where "Already have an account? Sign in" goes, if not back. */
  onSignIn?: () => void;
  closeIcon?: "close" | "chevron-back";
  /** Shown under the heading in place of the usual line. */
  note?: string;
  /** Shown in place of the usual heading. */
  heading?: string;
}

export const SignUpScreen: React.FC<SignUpScreenProps> = ({
  onSignUp,
  onBackToLogin,
  onSignIn,
  closeIcon = "chevron-back",
  note,
  heading,
}) => (
  <AuthForm
    mode="signup"
    onDone={onSignUp}
    onClose={onBackToLogin}
    closeIcon={closeIcon}
    note={note}
    heading={heading}
  />
);
