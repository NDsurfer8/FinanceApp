import React from "react";
import { ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../contexts/ThemeContext";
import { StandardHeader } from "../components/StandardHeader";
import { PrivacyPolicyContent } from "../components/LegalContent";

interface PrivacyPolicyScreenProps {
  navigation: any;
}

export const PrivacyPolicyScreen: React.FC<PrivacyPolicyScreenProps> = ({
  navigation,
}) => {
  const { colors } = useTheme();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <StandardHeader title="Privacy Policy" onBack={() => navigation.goBack()} />
        <PrivacyPolicyContent />
      </ScrollView>
    </SafeAreaView>
  );
};
