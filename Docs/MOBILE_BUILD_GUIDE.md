# Mobile build and installation

Android targets API 24 or newer. iOS targets 15.0 or newer. Both runners use com.spendmeld.app. Flutter 3.50.4 includes Dart 3.14.4. Web is a separate React client.

```sh
cd application
flutter doctor -v
flutter pub get --enforce-lockfile
dart format --output=none --set-exit-if-changed lib test
flutter analyze --no-pub
flutter test --no-pub
flutter run
```

**Android** — Install the Android SDK, accept licenses and use JDK 21. Build a debug APK with `flutter build apk --debug`. For a release configure the four Gradle variables in [Play Store setup](PLAY_STORE.md), including an absolute ANDROID_KEYSTORE_PATH. Run `flutter build apk --release` and `flutter build appbundle --release`. Only distribute verified signed outputs. Keep the signing identity consistent across upgrades. Play and direct installations may have different signing certificates.

**iOS** — Use macOS, Xcode, an installed simulator and CocoaPods. Check `pod --version` and `xcodebuild -version`. Run `flutter build ios --simulator --debug --no-codesign` and `flutter build ios --release --no-codesign`. Flutter handles plugin integration. Run pod install inside ios only if a Podfile exists. Open Runner.xcworkspace for a development device. See [iOS signing](IOS.md) and [release credentials](RELEASE_PROCESS.md).

For an invited build install Apple's TestFlight app, open the maintainer invitation on the device and select Install. An unsigned simulator app and an App Store submission IPA cannot be installed directly from Releases. There is no public beta URL configured here.

Before distribution, test both themes on phones and tablets. Try cancellation, Files save, sharing and clipboard. Scan screen and saved PNG with Google Pay, PhonePe, Paytm and BHIM using a controlled payee. Verify name, address and amount before cancelling without paying. Record device and app versions with results.
