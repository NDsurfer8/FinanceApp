import React, { useMemo } from "react";
import { View, StyleSheet } from "react-native";
import { Text } from "./ui/Text";
import { useTheme } from "../contexts/ThemeContext";
import {
  PRIVACY_POLICY,
  TERMS_OF_SERVICE,
  type LegalBlock,
} from "../content/legalText";

// The privacy policy and terms, shown by their screens and by the sign-in
// sheets. The words come from the website's pages (src/content/legalText.ts,
// written by scripts/legal-from-website.py), so the two cannot drift apart.

const useLegalStyles = () => {
  const { colors } = useTheme();
  return useMemo(
    () =>
      StyleSheet.create({
        title: {
          fontSize: 22,
          fontWeight: "700",
          color: colors.text,
          marginBottom: 8,
          textAlign: "center",
        },
        subtitle: {
          fontSize: 16,
          fontWeight: "600",
          color: colors.text,
          marginTop: 24,
          marginBottom: 12,
        },
        paragraph: {
          fontSize: 15,
          color: colors.textSecondary,
          lineHeight: 20,
          marginBottom: 12,
        },
        bulletPoint: {
          fontSize: 15,
          color: colors.textSecondary,
          lineHeight: 20,
          marginBottom: 8,
          paddingLeft: 16,
        },
        dateText: {
          fontSize: 12,
          color: colors.textTertiary,
          textAlign: "center",
          marginBottom: 16,
          fontStyle: "italic",
        },
        minorTitle: {
          fontSize: 15,
          fontWeight: "600",
          color: colors.text,
          marginTop: 8,
          marginBottom: 8,
        },
        lead: { fontWeight: "600", color: colors.text },
      }),
    [colors]
  );
};

const LegalText: React.FC<{ blocks: LegalBlock[] }> = ({ blocks }) => {
  const styles = useLegalStyles();
  return (
    <View>
      {blocks.map((block, index) => {
        const lead = block.lead ? (
          <Text style={styles.lead}>{block.lead} </Text>
        ) : null;
        switch (block.kind) {
          case "title":
            return (
              <Text key={index} style={styles.title}>
                {block.text}
              </Text>
            );
          case "date":
            return (
              <Text key={index} style={styles.dateText}>
                {block.text}
              </Text>
            );
          case "heading":
            return (
              <Text key={index} style={styles.subtitle}>
                {block.text}
              </Text>
            );
          case "subheading":
            return (
              <Text key={index} style={styles.minorTitle}>
                {block.text}
              </Text>
            );
          case "bullet":
            return (
              <Text key={index} style={styles.bulletPoint}>
                • {lead}
                {block.text}
              </Text>
            );
          default:
            return (
              <Text key={index} style={styles.paragraph}>
                {lead}
                {block.text}
              </Text>
            );
        }
      })}
    </View>
  );
};

export const PrivacyPolicyContent: React.FC = () => (
  <LegalText blocks={PRIVACY_POLICY} />
);

export const TermsOfServiceContent: React.FC = () => (
  <LegalText blocks={TERMS_OF_SERVICE} />
);
