import React, { useMemo } from "react";
import {
  View,
  StyleSheet,
  Modal,
  ScrollView,
  TouchableOpacity,
} from "react-native";
import { Text } from "./ui/Text";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "../contexts/ThemeContext";

// Single source of truth for the in-app legal text. Rendered by the
// Privacy Policy / Terms of Service screens and by the sign-in modals.

const useLegalStyles = () => {
  const { colors } = useTheme();
  return useMemo(
    () =>
      StyleSheet.create({
        title: {
          fontSize: 24,
          fontWeight: "bold",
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
          fontSize: 14,
          color: colors.textSecondary,
          lineHeight: 20,
          marginBottom: 12,
        },
        bulletPoint: {
          fontSize: 14,
          color: colors.textSecondary,
          lineHeight: 20,
          marginBottom: 8,
          paddingLeft: 16,
        },
        bulletList: { marginBottom: 16 },
        section: { marginBottom: 24 },
        contactInfo: {
          backgroundColor: colors.surfaceSecondary,
          padding: 16,
          borderRadius: 12,
          marginTop: 16,
        },
        contactText: {
          fontSize: 14,
          color: colors.textSecondary,
          textAlign: "center",
        },
        dateText: {
          fontSize: 12,
          color: colors.textTertiary,
          textAlign: "center",
          marginTop: 8,
          fontStyle: "italic",
        },
      }),
    [colors]
  );
};

export const PrivacyPolicyContent: React.FC = () => {
  const styles = useLegalStyles();
  return (
    <View>
    <Text style={styles.title}>Privacy Policy</Text>

    <View style={styles.section}>
      <Text style={styles.paragraph}>
        This privacy policy applies to the VectorFi app (hereby referred to
        as "Application") for mobile devices that was created by VectorFi
        (hereby referred to as "Service Provider") as a Freemium service.
        This service is intended for use "AS IS".
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Information Collection and Use</Text>
      <Text style={styles.paragraph}>
        The Application collects information when you download and use it.
        This information may include information such as:
      </Text>
      <View style={styles.bulletList}>
        <Text style={styles.bulletPoint}>
          • Your device's Internet Protocol address (e.g. IP address)
        </Text>
        <Text style={styles.bulletPoint}>
          • The pages of the Application that you visit, the time and date
          of your visit, the time spent on those pages
        </Text>
        <Text style={styles.bulletPoint}>
          • The time spent on the Application
        </Text>
        <Text style={styles.bulletPoint}>
          • The operating system you use on your mobile device
        </Text>
        <Text style={styles.bulletPoint}>
          • Financial data you enter, including income, expenses and budget limits
        </Text>
        <Text style={styles.bulletPoint}>
          • Biometric authentication preferences (Face ID/Touch ID settings)
        </Text>
        <Text style={styles.bulletPoint}>
          • Push notification preferences and interaction data
        </Text>
      </View>
      <Text style={styles.paragraph}>
        The Application does not gather precise information about the
        location of your mobile device.
      </Text>
      <Text style={styles.paragraph}>
        The Service Provider may use the information you provided to contact
        you from time to time to provide you with important information,
        required notices and marketing promotions.
      </Text>
      <Text style={styles.paragraph}>
        For a better experience, while using the Application, the Service
        Provider may require you to provide us with certain personally
        identifiable information, including but not limited to
        support@vectorfi.ai. The information that the Service Provider
        request will be retained by them and used as described in this
        privacy policy.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Biometric Authentication</Text>
      <Text style={styles.paragraph}>
        The Application may use Face ID or Touch ID for secure
        authentication to protect your financial information. When you
        enable biometric authentication, the Application stores your
        biometric preferences locally on your device.
      </Text>
      <Text style={styles.paragraph}>
        Biometric data (fingerprint or facial recognition data) is processed
        by your device's secure enclave and is never transmitted to our
        servers or stored in our systems. The Application only stores your
        preference to use biometric authentication, not the actual biometric
        data itself.
      </Text>
      <Text style={styles.paragraph}>
        You can disable biometric authentication at any time through the
        Application's settings, and this will immediately stop the use of
        biometric data for authentication.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>AI-Assisted Entry</Text>
      <Text style={styles.paragraph}>
        When you use Quick Add, the note you type or the receipt photo you
        choose is sent to our server and to our AI service provider,
        OpenAI, so it can be turned into budget entries. We send only
        that note or photo, your category names, your currency and the
        date. We do not send your name, email address or the rest of your
        budget. You can always enter transactions manually instead.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Push Notifications</Text>
      <Text style={styles.paragraph}>
        The Application sends push notifications for important financial
        reminders, including bill due dates and budget alerts. To provide these notifications, the Application may
        collect and process:
      </Text>
      <View style={styles.bulletList}>
        <Text style={styles.bulletPoint}>• Bill due dates and amounts</Text>
        <Text style={styles.bulletPoint}>• Budget spending thresholds</Text>
        <Text style={styles.bulletPoint}>
          • Notification interaction data (opens, dismissals)
        </Text>
      </View>
      <Text style={styles.paragraph}>
        You can control notification preferences through your device
        settings or within the Application's notification settings. You may
        opt out of push notifications at any time.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Financial Data Security</Text>
      <Text style={styles.paragraph}>
        The Application processes sensitive financial information and
        employs industry-standard security measures to protect your data:
      </Text>
      <View style={styles.bulletList}>
        <Text style={styles.bulletPoint}>
          • All data is encrypted in transit and at rest
        </Text>
        <Text style={styles.bulletPoint}>
          • Financial data is stored in secure, encrypted databases
        </Text>
        <Text style={styles.bulletPoint}>
          • Access to your financial data requires authentication
        </Text>
      </View>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Third Party Access</Text>
      <Text style={styles.paragraph}>
        Only aggregated, anonymized data is periodically transmitted to
        external services to aid the Service Provider in improving the
        Application and their service. The Service Provider may share your
        information with third parties in the ways that are described in
        this privacy statement.
      </Text>
      <Text style={styles.paragraph}>
        Please note that the Application utilizes third-party services that
        have their own Privacy Policy about handling data. Below are the
        links to the Privacy Policy of the third-party service providers
        used by the Application:
      </Text>
      <View style={styles.bulletList}>
        <Text style={styles.bulletPoint}>
          • Google Analytics for Firebase
        </Text>
        <Text style={styles.bulletPoint}>• Firebase Crashlytics</Text>
        <Text style={styles.bulletPoint}>• Expo</Text>
        <Text style={styles.bulletPoint}>• RevenueCat</Text>
        <Text style={styles.bulletPoint}>
          • Apple Authentication (Sign in with Apple)
        </Text>
        <Text style={styles.bulletPoint}>
          • Expo Notifications (push notifications)
        </Text>
      </View>
      <Text style={styles.paragraph}>
        The Service Provider may disclose User Provided and Automatically
        Collected Information:
      </Text>
      <View style={styles.bulletList}>
        <Text style={styles.bulletPoint}>
          • as required by law, such as to comply with a subpoena, or
          similar legal process;
        </Text>
        <Text style={styles.bulletPoint}>
          • when they believe in good faith that disclosure is necessary to
          protect their rights, protect your safety or the safety of others,
          investigate fraud, or respond to a government request;
        </Text>
        <Text style={styles.bulletPoint}>
          • with their trusted services providers who work on their behalf,
          do not have an independent use of the information we disclose to
          them, and have agreed to adhere to the rules set forth in this
          privacy statement.
        </Text>
      </View>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Opt-Out Rights</Text>
      <Text style={styles.paragraph}>
        You can stop all collection of information by the Application easily
        by uninstalling it. You may use the standard uninstall processes as
        may be available as part of your mobile device or via the mobile
        application marketplace or network.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Data Retention Policy</Text>
      <Text style={styles.paragraph}>
        The Service Provider will retain User Provided data for as long as
        you use the Application and for a reasonable time thereafter.
      </Text>
      <Text style={styles.paragraph}>
        If you'd like them to delete User Provided Data that you have
        provided via the Application, please contact them at
        support@vectorfi.ai and they will respond in a reasonable time.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Children</Text>
      <Text style={styles.paragraph}>
        The Service Provider does not use the Application to knowingly
        solicit data from or market to children under the age of 13.
      </Text>
      <Text style={styles.paragraph}>
        The Application does not address anyone under the age of 13. The
        Service Provider does not knowingly collect personally identifiable
        information from children under 13 years of age. In the case the
        Service Provider discover that a child under 13 has provided
        personal information, the Service Provider will immediately delete
        this from their servers. If you are a parent or guardian and you are
        aware that your child has provided us with personal information,
        please contact the Service Provider (support@vectorfi.ai) so that
        they will be able to take the necessary actions.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Security</Text>
      <Text style={styles.paragraph}>
        The Service Provider is concerned about safeguarding the
        confidentiality of your information. The Service Provider provides
        physical, electronic, and procedural safeguards to protect
        information the Service Provider processes and maintains.
      </Text>
      <Text style={styles.paragraph}>
        All financial data is encrypted using industry-standard encryption
        protocols.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Changes</Text>
      <Text style={styles.paragraph}>
        This Privacy Policy may be updated from time to time for any reason.
        The Service Provider will notify you of any changes to the Privacy
        Policy by updating this page with the new Privacy Policy. You are
        advised to consult this Privacy Policy regularly for any changes, as
        continued use is deemed approval of all changes.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Your Consent</Text>
      <Text style={styles.paragraph}>
        By using the Application, you are consenting to the processing of
        your information as set forth in this Privacy Policy now and as
        amended by us.
      </Text>
    </View>

    <View style={styles.contactInfo}>
      <Text style={styles.contactText}>
        If you have any questions regarding privacy while using the
        Application, or have questions about the practices, please contact
        the Service Provider via email at support@vectorfi.ai
      </Text>
    </View>

    <Text style={styles.dateText}>
      This privacy policy is effective as of September 5, 2025
    </Text>
    </View>
  );
};

export const TermsOfServiceContent: React.FC = () => {
  const styles = useLegalStyles();
  return (
    <View>
    <Text style={styles.title}>Terms & Conditions</Text>

    <View style={styles.section}>
      <Text style={styles.paragraph}>
        These terms and conditions apply to the VectorFi app (hereby
        referred to as "Application") for mobile devices that was created by
        VectorFi (hereby referred to as "Service Provider") as a Freemium
        service.
      </Text>
      <Text style={styles.paragraph}>
        Upon downloading or utilizing the Application, you are automatically
        agreeing to the following terms. It is strongly advised that you
        thoroughly read and understand these terms prior to using the
        Application. Unauthorized copying, modification of the Application,
        any part of the Application, or our trademarks is strictly
        prohibited. Any attempts to extract the source code of the
        Application, translate the Application into other languages, or
        create derivative versions are not permitted. All trademarks,
        copyrights, database rights, and other intellectual property rights
        related to the Application remain the property of the Service
        Provider.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Service Modifications</Text>
      <Text style={styles.paragraph}>
        The Service Provider is dedicated to ensuring that the Application
        is as beneficial and efficient as possible. As such, they reserve
        the right to modify the Application or charge for their services at
        any time and for any reason. The Service Provider assures you that
        any charges for the Application or its services will be clearly
        communicated to you.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Data Processing and Security</Text>
      <Text style={styles.paragraph}>
        The Application stores and processes personal data that you have
        provided to the Service Provider in order to provide the Service. It
        is your responsibility to maintain the security of your phone and
        access to the Application. The Service Provider strongly advise
        against jailbreaking or rooting your phone, which involves removing
        software restrictions and limitations imposed by the official
        operating system of your device. Such actions could expose your
        phone to malware, viruses, malicious programs, compromise your
        phone's security features, and may result in the Application not
        functioning correctly or at all.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>
        Financial Information
      </Text>
      <Text style={styles.paragraph}>
        The Application provides financial management and budgeting tools. By using these features, you acknowledge that:
      </Text>
      <View style={styles.bulletList}>
        <Text style={styles.bulletPoint}>
          • Information shown in the Application is for informational purposes only
        </Text>
        <Text style={styles.bulletPoint}>
          • The Service Provider is not a financial advisor, broker, or tax
          advisor
        </Text>
        <Text style={styles.bulletPoint}>
          • You should consult with qualified professionals for financial
          decisions
        </Text>
        <Text style={styles.bulletPoint}>
          • Calculations are based on the data you enter and may not be complete
        </Text>
        <Text style={styles.bulletPoint}>
          • Past performance does not guarantee future results
        </Text>
      </View>
      <Text style={styles.paragraph}>
        The Service Provider disclaims all liability for any financial
        decisions made based on information provided through the Application.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Subscription and Payment Terms</Text>
      <Text style={styles.paragraph}>
        The Application offers both free and premium subscription tiers.
        Premium features require an active subscription through RevenueCat:
      </Text>
      <View style={styles.bulletList}>
        <Text style={styles.bulletPoint}>
          • Subscriptions automatically renew unless cancelled
        </Text>
        <Text style={styles.bulletPoint}>
          • You may cancel at any time through your device settings
        </Text>
        <Text style={styles.bulletPoint}>
          • Refunds are subject to Apple/Google App Store policies
        </Text>
        <Text style={styles.bulletPoint}>
          • Price changes will be communicated in advance
        </Text>
      </View>
      <Text style={styles.paragraph}>
        The Service Provider reserves the right to modify subscription
        terms, features, or pricing with appropriate notice to users.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>User Responsibilities</Text>
      <Text style={styles.paragraph}>
        As a user of the Application, you agree to:
      </Text>
      <View style={styles.bulletList}>
        <Text style={styles.bulletPoint}>
          • Provide accurate and complete financial information
        </Text>
        <Text style={styles.bulletPoint}>
          • Maintain the security of your account credentials
        </Text>
        <Text style={styles.bulletPoint}>
          • Not use the Application for illegal or fraudulent purposes
        </Text>
        <Text style={styles.bulletPoint}>
          • Not attempt to reverse engineer or hack the Application
        </Text>
        <Text style={styles.bulletPoint}>
          • Report any security vulnerabilities or bugs
        </Text>
        <Text style={styles.bulletPoint}>
          • Comply with all applicable laws and regulations
        </Text>
      </View>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Limitation of Liability</Text>
      <Text style={styles.paragraph}>
        To the maximum extent permitted by law, the Service Provider shall
        not be liable for any indirect, incidental, special, consequential,
        or punitive damages, including but not limited to loss of profits,
        data, use, goodwill, or other intangible losses resulting from:
      </Text>
      <View style={styles.bulletList}>
        <Text style={styles.bulletPoint}>
          • Your use or inability to use the Application
        </Text>
        <Text style={styles.bulletPoint}>
          • Any financial decisions made based on Application data
        </Text>
        <Text style={styles.bulletPoint}>
          • Unauthorized access to or alteration of your data
        </Text>
        <Text style={styles.bulletPoint}>
          • Any other matter relating to the Application
        </Text>
      </View>
      <Text style={styles.paragraph}>
        The Service Provider's total liability shall not exceed the amount
        you paid for the Application in the 12 months preceding the claim.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Third-Party Services</Text>
      <Text style={styles.paragraph}>
        Please note that the Application utilizes third-party services that
        have their own Terms and Conditions. Below are the links to the
        Terms and Conditions of the third-party service providers used by
        the Application:
      </Text>
      <View style={styles.bulletList}>
        <Text style={styles.bulletPoint}>
          • Google Analytics for Firebase
        </Text>
        <Text style={styles.bulletPoint}>• Firebase Crashlytics</Text>
        <Text style={styles.bulletPoint}>• Expo</Text>
        <Text style={styles.bulletPoint}>• RevenueCat</Text>
        <Text style={styles.bulletPoint}>
          • Apple Authentication (Sign in with Apple)
        </Text>
        <Text style={styles.bulletPoint}>
          • Expo Notifications (push notifications)
        </Text>
        <Text style={styles.bulletPoint}>• Firebase Realtime Database</Text>
        <Text style={styles.bulletPoint}>• Firebase Cloud Functions</Text>
      </View>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Internet Connectivity</Text>
      <Text style={styles.paragraph}>
        Please be aware that the Service Provider does not assume
        responsibility for certain aspects. Some functions of the
        Application require an active internet connection, which can be
        Wi-Fi or provided by your mobile network provider. The Service
        Provider cannot be held responsible if the Application does not
        function at full capacity due to lack of access to Wi-Fi or if you
        have exhausted your data allowance.
      </Text>
      <Text style={styles.paragraph}>
        If you are using the application outside of a Wi-Fi area, please be
        aware that your mobile network provider's agreement terms still
        apply. Consequently, you may incur charges from your mobile provider
        for data usage during the connection to the application, or other
        third-party charges. By using the application, you accept
        responsibility for any such charges, including roaming data charges
        if you use the application outside of your home territory (i.e.,
        region or country) without disabling data roaming. If you are not
        the bill payer for the device on which you are using the
        application, they assume that you have obtained permission from the
        bill payer.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Device Responsibility</Text>
      <Text style={styles.paragraph}>
        Similarly, the Service Provider cannot always assume responsibility
        for your usage of the application. For instance, it is your
        responsibility to ensure that your device remains charged. If your
        device runs out of battery and you are unable to access the Service,
        the Service Provider cannot be held responsible.
      </Text>
      <Text style={styles.paragraph}>
        In terms of the Service Provider's responsibility for your use of
        the application, it is important to note that while they strive to
        ensure that it is updated and accurate at all times, they do rely on
        third parties to provide information to them so that they can make
        it available to you. The Service Provider accepts no liability for
        any loss, direct or indirect, that you experience as a result of
        relying entirely on this functionality of the application.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>
        Application Updates and Termination
      </Text>
      <Text style={styles.paragraph}>
        The Service Provider may wish to update the application at some
        point. The application is currently available as per the
        requirements for the operating system (and for any additional
        systems they decide to extend the availability of the application
        to) may change, and you will need to download the updates if you
        want to continue using the application. The Service Provider does
        not guarantee that it will always update the application so that it
        is relevant to you and/or compatible with the particular operating
        system version installed on your device. However, you agree to
        always accept updates to the application when offered to you. The
        Service Provider may also wish to cease providing the application
        and may terminate its use at any time without providing termination
        notice to you. Unless they inform you otherwise, upon any
        termination, (a) the rights and licenses granted to you in these
        terms will end; (b) you must cease using the application, and (if
        necessary) delete it from your device.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Intellectual Property</Text>
      <Text style={styles.paragraph}>
        The Application and its original content, features, and
        functionality are and will remain the exclusive property of the
        Service Provider and its licensors. The Application is protected by
        copyright, trademark, and other laws. The Service Provider's
        trademarks and trade dress may not be used in connection with any
        product or service without the Service Provider's prior written
        consent.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Disclaimers</Text>
      <Text style={styles.paragraph}>
        The Application is provided "as is" and "as available" without any
        warranties of any kind, either express or implied. The Service
        Provider disclaims all warranties, including but not limited to:
      </Text>
      <View style={styles.bulletList}>
        <Text style={styles.bulletPoint}>
          • Warranties of merchantability and fitness for a particular
          purpose
        </Text>
        <Text style={styles.bulletPoint}>
          • Warranties that the Application will be uninterrupted or
          error-free
        </Text>
        <Text style={styles.bulletPoint}>
          • Warranties regarding the accuracy or reliability of financial
          data
        </Text>
        <Text style={styles.bulletPoint}>
          • Warranties that defects will be corrected
        </Text>
      </View>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>Governing Law</Text>
      <Text style={styles.paragraph}>
        These Terms shall be governed by and construed in accordance with
        the laws of the jurisdiction in which the Service Provider operates,
        without regard to its conflict of law provisions. Any disputes
        arising from these Terms or your use of the Application shall be
        resolved through binding arbitration or in the courts of the Service
        Provider's jurisdiction.
      </Text>
    </View>

    <View style={styles.section}>
      <Text style={styles.subtitle}>
        Changes to These Terms and Conditions
      </Text>
      <Text style={styles.paragraph}>
        The Service Provider may periodically update their Terms and
        Conditions. Therefore, you are advised to review this page regularly
        for any changes. The Service Provider will notify you of any changes
        by posting the new Terms and Conditions on this page.
      </Text>
    </View>

    <View style={styles.contactInfo}>
      <Text style={styles.contactText}>
        If you have any questions or suggestions about the Terms and
        Conditions, please do not hesitate to contact the Service Provider
        at support@vectorfi.ai.
      </Text>
    </View>

    <Text style={styles.dateText}>
      These terms and conditions are effective as of September 5, 2025
    </Text>
    </View>
  );
};

interface LegalModalProps {
  visible: boolean;
  type: "privacy" | "terms";
  onClose: () => void;
}

// Page-sheet presentation of the legal text, used before sign-in.
export const LegalModal: React.FC<LegalModalProps> = ({
  visible,
  type,
  onClose,
}) => {
  const { colors } = useTheme();
  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            paddingHorizontal: 16,
            paddingVertical: 12,
            borderBottomWidth: StyleSheet.hairlineWidth,
            borderBottomColor: colors.border,
          }}
        >
          <TouchableOpacity
            onPress={onClose}
            hitSlop={12}
            accessibilityRole="button"
            accessibilityLabel="Close"
          >
            <Ionicons name="close" size={24} color={colors.textSecondary} />
          </TouchableOpacity>
          <Text style={{ fontSize: 17, fontWeight: "600", color: colors.text }}>
            {type === "privacy" ? "Privacy Policy" : "Terms of Service"}
          </Text>
          <View style={{ width: 24 }} />
        </View>
        <ScrollView
          contentContainerStyle={{ padding: 20, paddingBottom: 40 }}
          showsVerticalScrollIndicator={false}
        >
          {type === "privacy" ? (
            <PrivacyPolicyContent />
          ) : (
            <TermsOfServiceContent />
          )}
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
};
