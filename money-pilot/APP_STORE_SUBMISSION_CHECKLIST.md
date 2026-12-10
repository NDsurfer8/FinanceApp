# App Store Submission Checklist - Budget Geek

## ✅ Pre-Submission Checklist

### 1. Encryption Declaration ✅

- [x] **Info.plist Updated**: `ITSAppUsesNonExemptEncryption = true`
- [x] **Documentation Created**: `ENCRYPTION_DOCUMENTATION.md`
- [x] **Encryption Library**: `react-native-crypto-js` documented

### 0. Rename to Budget Geek: console steps still to do

So that nothing during sign-in still says "VectorFi":

- [ ] **Google sign-in sheet**: Google Cloud console → OAuth consent screen → App name → "Budget Geek"
- [ ] **Sign-in emails, app name**: Firebase console → Project settings → Public-facing name → "Budget Geek"
- [ ] **Sign-in emails, sender name**: Firebase console → Authentication → Templates → set the sender name to "Budget Geek" (password reset and email verification)
- [ ] **New build**: the home-screen name and the Face ID / camera / photo prompts only change with a new build
- [x] Terms and Privacy now name Budget Geek as the service provider (in the app and in both .txt files); any copy published on the website must be updated to match
- [ ] **Optional**: the website links now go to budgetgeek.ai (the site must be live there, with HTTPS); the support email is now support@budgetgeek.ai (the mailbox must exist and receive mail); emails are sent from vectorfi-888.firebaseapp.com unless a custom email domain is set up

### 2. App Store Connect Setup

- [ ] **App Information**: Complete app metadata
- [ ] **Screenshots**: Add screenshots for all device sizes
- [ ] **App Description**: Write compelling app description
- [ ] **Keywords**: Optimize app store keywords
- [ ] **Privacy Policy**: Ensure privacy policy is up to date

### 3. Build Preparation

- [ ] **Version Number**: Update to 1.0.9 (or next version)
- [ ] **Build Number**: Increment build number
- [ ] **Test Flight**: Test on TestFlight first
- [ ] **Crash Testing**: Ensure no crashes on different devices

### 4. Encryption Documentation Upload

- [ ] **Upload Documentation**: Use the "Upload" button in App Store Connect
- [ ] **Attach File**: Upload `ENCRYPTION_DOCUMENTATION.md`
- [ ] **Provide Summary**: Brief explanation of encryption usage

## 🔐 Encryption Submission Steps

### Step 1: App Store Connect

1. Go to your app in App Store Connect
2. Navigate to "App Information" → "App Encryption"
3. Click "Upload" button
4. Attach the `ENCRYPTION_DOCUMENTATION.md` file

### Step 2: Documentation Summary

Provide this summary when uploading:

```
Budget Geek uses AES encryption via react-native-crypto-js library to protect user financial data.
The app encrypts sensitive financial information including transactions, assets, debts, goals,
and budget settings. Encryption is user-configurable and keys are stored locally on device.
This implementation ensures user privacy and data security for financial information.
```

### Step 3: Review Process

- Apple will review your encryption documentation
- This may add 1-2 days to review time
- Be prepared to provide additional details if requested

## 📱 App Store Review Guidelines

### What Apple Will Check

- [ ] **Encryption Declaration**: Matches actual implementation
- [ ] **Documentation**: Complete and accurate
- [ ] **Privacy Policy**: Mentions encryption usage
- [ ] **User Interface**: Clear about encryption features

### Common Issues to Avoid

- [ ] **Inconsistent Declaration**: Info.plist doesn't match actual usage
- [ ] **Incomplete Documentation**: Missing technical details
- [ ] **No Privacy Policy**: Encryption not mentioned in privacy policy
- [ ] **Poor User Communication**: Users don't understand encryption features

## 🚀 Submission Process

### 1. Final Build

```bash
# Build for production
eas build --platform ios --profile production
```

### 2. Upload to App Store Connect

- Use EAS Submit or Xcode
- Ensure encryption documentation is uploaded
- Double-check all metadata

### 3. Submit for Review

- Submit for review in App Store Connect
- Monitor review status
- Be prepared for potential questions about encryption

## 📞 Support Resources

### Apple Documentation

- [App Store Review Guidelines](https://developer.apple.com/app-store/review/guidelines/)
- [Encryption Export Compliance](https://developer.apple.com/documentation/security/complying_with_encryption_export_regulations)

### Contact Information

- **Apple Developer Support**: Available through developer portal
- **Review Team**: Can contact through App Store Connect

## ✅ Final Checklist

Before submitting:

- [ ] Encryption declaration is `true` in Info.plist
- [ ] Documentation is uploaded to App Store Connect
- [ ] Privacy policy mentions encryption
- [ ] App has been tested thoroughly
- [ ] All metadata is complete
- [ ] Screenshots are uploaded
- [ ] App description is compelling
- [ ] Keywords are optimized

## 🎯 Expected Timeline

- **Documentation Review**: 1-2 business days
- **App Review**: 1-3 business days
- **Total Time**: 2-5 business days

## 📝 Notes

- Keep the encryption documentation file for future updates
- Update documentation if encryption implementation changes
- Monitor App Store Connect for any review feedback
- Be prepared to provide additional technical details if requested
