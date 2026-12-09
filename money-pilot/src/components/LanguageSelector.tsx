import { SheetHeader } from "./ui/SheetHeader";
import React from "react";
import {
  View,
  TouchableOpacity,
  StyleSheet,
  Modal,
} from "react-native";
import { Text } from "./ui/Text";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../contexts/ThemeContext";
import { useLanguage } from "../contexts/LanguageContext";
import { useTranslation } from "react-i18next";
import { LanguageAwareText } from "./LanguageAwareText";

interface LanguageSelectorProps {
  visible: boolean;
  onClose: () => void;
}

export const LanguageSelector: React.FC<LanguageSelectorProps> = ({
  visible,
  onClose,
}) => {
  const { colors } = useTheme();
  const { currentLanguage, changeLanguage, availableLanguages } = useLanguage();
  const { t } = useTranslation();

  const handleLanguageSelect = async (languageCode: string) => {
    await changeLanguage(languageCode);
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <SheetHeader
          title={t("settings.language")}
          onClose={onClose}
          closeLabel={t("common.close")}
        />

        <View style={styles.languageList}>
          {availableLanguages.map((language) => (
            <TouchableOpacity
              key={language.code}
              style={[
                styles.languageItem,
                {
                  backgroundColor: colors.surface,
                  borderBottomColor: colors.border,
                },
                currentLanguage === language.code && {
                  backgroundColor: colors.primary + "20",
                },
              ]}
              onPress={() => handleLanguageSelect(language.code)}
            >
              <View style={styles.languageInfo}>
                <LanguageAwareText
                  style={[styles.languageName, { color: colors.text }]}
                  maxLines={2}
                >
                  {language.nativeName}
                </LanguageAwareText>
                <LanguageAwareText
                  style={[
                    styles.languageEnglish,
                    { color: colors.textSecondary },
                  ]}
                  maxLines={1}
                >
                  {language.name}
                </LanguageAwareText>
              </View>
              {currentLanguage === language.code && (
                <Ionicons name="checkmark" size={24} color={colors.primary} />
              )}
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
  },
  title: {
    fontSize: 18,
    fontWeight: "600",
  },
  closeButton: {
    padding: 4,
  },
  // One rounded card, like the rest of the app, instead of full-width
  // rows with square ends.
  languageList: {
    marginHorizontal: 16,
    marginTop: 4,
    borderRadius: 22,
    overflow: "hidden",
  },
  languageItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    minHeight: 56,
  },
  languageInfo: {
    flex: 1,
    marginRight: 12,
  },
  languageName: {
    fontSize: 16,
    fontWeight: "500",
    marginBottom: 2,
  },
  languageEnglish: {
    fontSize: 14,
  },
});
