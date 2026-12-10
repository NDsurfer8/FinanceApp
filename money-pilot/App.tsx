import React, { JSX } from "react";
import { StyleSheet } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { KeyboardProvider } from "react-native-keyboard-controller";
import { MainApp } from "./src/components/MainApp";
import { ErrorBoundary } from "./src/components/ErrorBoundary";
import { ThemeProvider } from "./src/contexts/ThemeContext";
import "./src/config/i18n";

export default function App(): JSX.Element {
  return (
    <GestureHandlerRootView style={styles.root}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <ErrorBoundary>
            <ThemeProvider>
              <MainApp />
            </ThemeProvider>
          </ErrorBoundary>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
