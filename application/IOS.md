# SpendMeld on iOS

Follow [mobile setup](README.md) on macOS. The project uses Swift Package Manager and targets iOS 16 or later.

1. Run npm run mobile:sync from the repository root and open application/ios/App/App.xcodeproj. Let dependencies resolve. Re-run sync if a local Capacitor package is missing.
2. In the App target choose Signing & Capabilities, your development team and a unique bundle ID. Set the marketing version and increase the build number. Confirm URL schemes, app name, icons, launch screen, device orientation, safe areas and support contact.
3. Test the App scheme in a simulator and on a physical device. Check PDF, Excel and QR sharing, offline cold start, encrypted storage after device restart, system-browser login, account deletion and session expiry. Use only a real HTTPS endpoint.
4. The included PrivacyInfo.xcprivacy declares file timestamp access for the cache export plugin. Review every SDK, the final privacy report, data collection declarations, export compliance and App Store privacy answers before release.
5. For distribution, enroll in the Apple Developer Program, create the App Store Connect record, choose a device archive target, then Product → Archive → Distribute App. Validate in TestFlight before submitting for review with dedicated demo credentials. Keep certificates and signing secrets out of source control.

For an App Store launch with Google as the primary login, review [Apple guideline 4.8](https://developer.apple.com/app-store/review/guidelines/#login-services). Plan an equivalent privacy-preserving sign-in option such as Sign in with Apple unless a documented exception covers your app. The current connected client implements Google sign-in, optional phone verification and optional email/password, and does not implement Sign in with Apple.

See [Capacitor iOS](https://capacitorjs.com/docs/ios) and [App Store Connect Help](https://developer.apple.com/help/app-store-connect/).

For localhost, use the [simulator guide](../SpendMeld-Setup.md#connect-a-debug-app-to-your-computer). Confirm the staging build uses normal HTTPS trust. Review phone numbers and verification providers in the app privacy declarations.
