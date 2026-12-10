import React, { useRef } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import { Text } from "./ui/Text";
import { SheetHeader } from "./ui/SheetHeader";
import { useTheme } from "../contexts/ThemeContext";
import { tapFeedback } from "../utils/feedback";

interface ExportYearSelectorProps {
  /** The years to offer, newest first; null keeps the sheet closed. */
  years: number[] | null;
  /** Called with the chosen year, or with nothing for every year. */
  onPick: (year?: number) => void;
  onClose: () => void;
}

/**
 * Asks which year to export. A plain list, so every year is on offer on
 * both iPhone and Android however long someone has used the app.
 */
export const ExportYearSelector: React.FC<ExportYearSelectorProps> = ({
  years,
  onPick,
  onClose,
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  // The list stays as it was while the sheet slides away.
  const shown = useRef<number[]>([]);
  if (years) shown.current = years;
  const choices: { key: string; label: string; year?: number }[] = [
    ...shown.current.map((year) => ({
      key: String(year),
      label: String(year),
      year,
    })),
    { key: "all", label: t("export.all_years") },
  ];

  return (
    <Modal
      visible={years !== null}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[styles.container, { backgroundColor: colors.backdrop }]}>
        <SheetHeader
          title={t("export.choose_year")}
          onClose={onClose}
          closeLabel={t("common.close")}
        />
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.card}>
            {choices.map((choice, index) => (
              <Pressable
                key={choice.key}
                accessibilityRole="button"
                onPress={() => {
                  tapFeedback();
                  onPick(choice.year);
                }}
                style={({ pressed }) => [
                  styles.row,
                  {
                    backgroundColor: colors.surface,
                    borderBottomColor: colors.borderLight,
                  },
                  index === choices.length - 1 && { borderBottomWidth: 0 },
                  pressed && { opacity: 0.6 },
                ]}
              >
                <Text style={[styles.label, { color: colors.text }]}>
                  {choice.label}
                </Text>
                <Ionicons
                  name="download-outline"
                  size={20}
                  color={colors.textSecondary}
                />
              </Pressable>
            ))}
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 32 },
  card: { borderRadius: 22, overflow: "hidden" },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 18,
    paddingVertical: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  label: { fontSize: 17, fontWeight: "500" },
});
