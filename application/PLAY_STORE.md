# SpendMeld • Google Play launch guide

Use this guide after [building and testing the mobile client](README.md). The included Android project is unsigned for release. No developer account, private signing key or published listing is bundled. Review Play Console’s current requirements before each release.

## 1. Create the publishing account

Register at [Google Play Console](https://play.google.com/console/). Choose personal or organization based on the actual publisher. Complete identity, contact and device verification as prompted. Organizations may need a D-U-N-S number. Google lists a one-time US$25 registration fee in its [registration guide](https://support.google.com/googleplay/android-developer/answer/6112435).

## 2. Lock down identity and production configuration

- Pick a unique reverse-domain application ID you control. The template uses dev.outlay.app. Before the first upload update application/capacitor.config.json, Android namespace and applicationId in android/app/build.gradle, the package and path of MainActivity.java, values/strings.xml, the instrumented test and the Xcode bundle identifier. Search the repository for the old ID. Changing the application ID after publication creates a different Play app.
- Check the included SpendMeld icons and splash art in the launcher and on different screens. Prepare an honest store title, short and full descriptions, contact email, a 512 × 512 icon, a 1024 × 500 feature graphic and device screenshots using fictional data. Verify current listing dimensions in the console.
- The supplied Android project uses minSdk 26, compileSdk 37 and targetSdk 37. Install the matching SDK platform in Android Studio and select JDK 21 for Gradle. Check [target API policy](https://support.google.com/googleplay/android-developer/answer/16561298) at upload time. Increase versionCode on every upload and set versionName for users.
- Deploy the real API behind HTTPS. Set APP_ORIGIN, VITE_PRIVACY_CONTACT and VITE_PRIVACY_DETAILS in the server .env and rebuild web and API. Set the public privacy variables in the mobile build shell. The server URL is chosen at runtime. Confirm there is no test host or placeholder content in the release. Run npm run mobile:sync from the root.
- Verify the store name and package ownership, then create the app in Play Console. Choose its default language, app type, pricing, category and countries. Confirm that you can support users in each launch market.

## 3. Make a signed Android App Bundle

1. From the repository root run `npm run android -w @outlay/application`. Let Gradle finish syncing. Run tests and lint with `./gradlew :app:testDebugUnitTest :app:lintDebug` from application/android. Use `./gradlew :app:connectedDebugAndroidTest` with a connected emulator or phone.
2. In Android Studio select **Build → Generate Signed Bundle / APK → Android App Bundle**. Choose module app and create or select an upload keystore outside the repository. Use strong passwords. Back up the keystore, alias and recovery information separately in protected storage.
3. Select the release variant and choose an output directory. Locate the .aab in that directory. Running bundleRelease alone without a signing configuration gives an unsigned artifact. Never upload the debug APK as the production bundle.
4. Enroll in **Play App Signing** when prompted. Google signs delivered APKs with the app signing key. Keep the upload key private. Follow [Android’s signing guide](https://developer.android.com/studio/publish/app-signing). Never commit a keystore, Play service account JSON, key password or store credentials.

## 4. Complete App content

| Console item | What to check |
| --- | --- |
| Privacy policy | Publish a publicly readable, non-geofenced HTTPS page at /privacy. Replace deployment placeholders and review the actual operator, support contact, processors, retention, backups, deletion and security disclosures. Make the same policy accessible inside the app. |
| Account deletion | Submit the full HTTPS URL ending in /delete-account. Test from a signed-out browser without installing the app. Sign in, open Delete account, confirm using a password or a recent Google or phone-only login and the word DELETE. Provide a verified support path for lost-password cases. Describe retained shared activity and backup expiry. |
| Data safety | Map account names, email, phone numbers, Twilio verification, IDs, user-entered financial records, group sharing, server logs, exports, network transport, backups and every third-party SDK to the current definitions. Review the final binary and infrastructure. Do not claim that no data is collected. |
| Financial features | Complete the declaration for the actual product. Describe the INR UPI payment QR generator, card references stored on device, budgeting and user-reported repayments. Payers use their own bank apps to authorize transfers. Disclose all applicable financial features. |
| App access | Supply the HTTPS server address and dedicated, working reviewer credentials and English steps to access a pre-populated group. Use test data and a second account for the confirmation flow. Use dedicated reviewer access that works without your personal phone, expiring text codes or production admin credentials. |
| Other declarations | Complete content rating, target audience, ads, permissions and any country-specific requirements. Inspect the merged release manifest. The OTP screen supports manual entry without SMS read permissions. Exclude local CA and inbox settings. Remove permissions you do not use. |

Check Google’s [user data policy](https://support.google.com/googleplay/android-developer/answer/10144311), [deletion guidance](https://support.google.com/googleplay/android-developer/answer/13327111) and [financial declaration](https://support.google.com/googleplay/android-developer/answer/13849271). Treat the included privacy copy as a deployment template pending review.

## 5. Test, release and operate

1. Upload the signed AAB to Internal testing. Add testers and share the opt-in link privately. Install from Play and review the pre-launch report. Test both first-launch choices, airplane-mode backup and restore, reconnect after a failed save, Google callback, SMS verification with a consenting user, card auto-lock, QR scans with multiple UPI apps, accessibility, transfers, deletion and exports.
2. For a personal developer account created after November 13, 2023, Google requires at least 12 testers continuously opted in to a closed test for at least 14 days before applying for production access. Internal testing alone does not meet this condition. Record feedback and fixes and apply through the dashboard. Check [current eligibility](https://support.google.com/googleplay/android-developer/answer/14151465).
3. Resolve policy issues and crashes. Upload or promote the reviewed bundle, add release notes, confirm availability and submit for review. Approval and timing are Google’s decisions.
4. Monitor Android vitals, API errors and support reports. Use staged rollout for eligible updates, halt a problematic rollout and ship a corrected, higher versionCode. Keep the backend compatible with installed clients. Never assume that a previous bundle can simply be reuploaded.
