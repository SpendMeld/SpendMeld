# SpendMeld mobile

This folder contains the Flutter app for Android and iOS. Follow the [development guide](../Docs/MOBILE.md) for setup and the [device checklist](../Docs/MOBILE_BUILD_GUIDE.md) before distribution.

Every push to main that touches this folder triggers a new [GitHub preview release](https://github.com/SpendMeld/SpendMeld/releases) after CI passes. Look for the matching commit and download the APK for Android or the Simulator ZIP for Xcode on Mac. Use synthetic data only. The temporary Android signing key changes between builds. Uninstalling the previous preview clears local data.

For a production build, follow the [signing and release guide](../Docs/RELEASE_PROCESS.md).
