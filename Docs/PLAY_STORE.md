# Android and Google Play

Start with [Flutter development](MOBILE.md). A debug APK is for testing. This source distribution has no signing key or store credentials.

## Test

```sh
cd application
flutter pub get --enforce-lockfile
flutter analyze
flutter test
flutter build apk --debug
```

The debug APK is under `build/app/outputs/flutter-apk/`. Install on a test phone with `flutter install --debug` or use `flutter run`. Test offline startup, database connectivity, physical keyboard and small-screen layouts, airplane mode, application switching, file import and sharing. Confirm a debug-only HTTP endpoint is rejected in a release build.

## Sign and build

1. Confirm the final application ID, namespace and Kotlin package under `android/app`. This project defaults to `com.spendmeld.app`. Verify availability before creating a listing. For an existing application, use its original package name, signing setup and upgrade path.
2. Increase `version` and the build number after `+` in `pubspec.yaml` for every upload. Check Play Console's current target SDK and eligibility requirements and update the toolchain as necessary.
3. For a new app, create an upload key outside the repository and keep an encrypted backup. Store its passwords in a secret manager. For example, run the following commands in Bash on a private workstation. Use the same absolute file path for subsequent builds.

```bash
umask 077
mkdir -p "$HOME/.config/spendmeld"
export ANDROID_KEYSTORE_PATH="$HOME/.config/spendmeld/upload.jks"
export ANDROID_KEY_ALIAS=upload
keytool -genkeypair -v -keystore "$ANDROID_KEYSTORE_PATH" -storetype JKS \
  -alias "$ANDROID_KEY_ALIAS" -keyalg RSA -keysize 3072 -validity 10000
```

For each release session supply all four signing variables. Use the two paths and alias values above as applicable. Do not run key generation again.

```bash
export ANDROID_KEYSTORE_PATH="$HOME/.config/spendmeld/upload.jks"
export ANDROID_KEY_ALIAS=upload
read -rsp 'Keystore password > ' ANDROID_KEYSTORE_PASSWORD && echo
read -rsp 'Upload key password > ' ANDROID_KEY_PASSWORD && echo
export ANDROID_KEYSTORE_PASSWORD ANDROID_KEY_PASSWORD
flutter build appbundle --release --dart-define=API_URL=https://money.example.com
jarsigner -verify -verbose -certs build/app/outputs/bundle/release/app-release.aab
unset ANDROID_KEYSTORE_PASSWORD ANDROID_KEY_PASSWORD
```

Replace the example origin with the public SpendMeld site or omit the define for an offline-first setup with manual server entry. The Gradle release configuration only signs when the upload environment is provided. Verify that the artifact is signed by your expected upload certificate before uploading it.

## Publish via Play Console

1. Create or select the app in [Google Play Console](https://play.google.com/console/), complete publisher verification and configure Play App Signing.
2. Prepare the title, short and full descriptions, icon, feature graphic, screenshots and support contact. Use fictional expenses in screenshots.
3. Review Data safety, financial features, content rating, access instructions, target audience, ads, encryption and any required declarations for the deployed app. Configure a public privacy policy and account deletion page. Check the live `/privacy` and `/delete-account` pages. Provide reviewers with working test access if login is required.
4. Upload the signed AAB to internal testing. Install the Play-delivered version and test restore, sign-in, background locking, shared bills, phone linking, UPI QR, export, deletion and upgrade from a previous test build.
5. Complete the testing requirements shown in Play Console, resolve pre-launch findings, submit for review and monitor a staged rollout. Keep corresponding GPL source, build instructions and notices available with each release.

See [Flutter's Android release guide](https://docs.flutter.dev/deployment/android) and [Google Play developer help](https://support.google.com/googleplay/android-developer/). The GitHub workflow creates debug builds only and never publishes.

## Choosing the Android package

Use the standard AAB for manual SMS paste. Use the SMS AAB only if automatic money management qualifies as core functionality and Google Play approves the restricted permission declaration. Review [Google’s current policy](https://support.google.com/googleplay/android-developer/answer/10208820), update the store listing, privacy policy and Data safety answers, and demonstrate the opt-in and refusal flows. This app does not send SMS or run a background SMS receiver. Permission approval is not guaranteed. Never submit preview-signed packages.
