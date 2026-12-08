import React from "react";
import { ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTheme } from "../contexts/ThemeContext";
import { StandardHeader } from "../components/StandardHeader";
import { TermsOfServiceContent } from "../components/LegalContent";

interface TermsOfServiceScreenProps {
  navigation: any;
}

export const TermsOfServiceScreen: React.FC<TermsOfServiceScreenProps> = ({
  navigation,
}) => {
  const { colors } = useTheme();

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView
        contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
        showsVerticalScrollIndicator={false}
      >
        <StandardHeader title="Terms of Service" onBack={() => navigation.goBack()} />
        <TermsOfServiceContent />
      </ScrollView>
    </SafeAreaView>
  );
};
