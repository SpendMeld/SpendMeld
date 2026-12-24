# iOS and TestFlight

## Try the simulator build

On a Mac with Xcode and a compatible iOS Simulator runtime, download the `-ios-simulator.zip` from [Releases](https://github.com/SpendMeld/SpendMeld/releases). [Verify the digest](RELEASE_PROCESS.md), extract the ZIP, open Simulator and drag Runner.app onto the simulated device. Use a fresh simulator and synthetic data. This debug build can replace an existing simulator installation. It cannot run on an iPhone.

## Install on an iPhone

There is no public TestFlight invitation or App Store listing linked here yet. For a personal development build, connect your iPhone to your Mac, enable Developer Mode if prompted, configure signing as described below and select the phone as the Run destination in Xcode.

Use macOS, Flutter 3.50.4 and Xcode. Start with [Flutter development](MOBILE.md). Verify available runtimes using `flutter doctor -v`.

```sh
cd application
open -a Simulator
flutter pub get --enforce-lockfile
flutter build ios --simulator --debug --no-codesign
flutter devices
flutter run
```

The simulator can use the Compose host at `http://localhost:8080` in debug mode. A physical iPhone should use a reachable, trusted HTTPS server.

1. Open `ios/Runner.xcworkspace` in Xcode. Select the Runner target, set the developer team, check the bundle ID and configure signing. Verify that the identifier is registered for your team. The template uses `com.spendmeld.app` and iOS 15 as its deployment target.
2. Set a new build number in `pubspec.yaml`. Configure the public server and privacy policy. Review actual network usage, Google and phone login, third-party SDK disclosures, account deletion, document export, platform sign-in rules and encryption declarations.
3. Test offline launch, backup restore, the card locker and PDF, Excel and QR sharing on a real iPhone and iPad. Check the application switcher and test a return from browser sign-in.
4. Build with `flutter build ipa --release --dart-define=API_URL=https://money.example.com` using your deployment origin. Review the archive under `build/ios/archive` and the IPA under `build/ios/ipa`. Keep signing and distribution credentials outside Git.
5. Before any store distribution, review GPLv3 and platform distribution terms with the rights holders. If the terms cannot be met, resolve licensing before distributing. Upload an authorized build with Xcode Organizer or Transporter, test via TestFlight and then submit through [App Store Connect](https://appstoreconnect.apple.com/).

See [Flutter's iOS release guide](https://docs.flutter.dev/deployment/ios). CI validates simulator and unsigned device builds. See [release automation](RELEASE_PROCESS.md) for optional signing and upload.
