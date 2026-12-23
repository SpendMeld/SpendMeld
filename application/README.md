# Build the SpendMeld mobile apps

The Android and iOS projects package the compiled React screens locally using Capacitor 9. Choose **Continue offline** to create or restore a passphrase-protected ledger without a server. Turn on **Use remote database** and choose **Connect to server** for shared data on the website’s HTTPS API. PostgreSQL stays on the server. Changes to screens belong in apps/web/src, native integrations in application/android and application/ios, and business rules in apps/api.

## Localhost testing

For hot reload, run `npm ci --ignore-scripts` then `npm run dev:mobile` from the root. Open [localhost:5173](http://localhost:5173). Try the encrypted offline vault first. Reload and enable the switch for the local API. Use `+12025550123` with the [development inbox](http://localhost:8025). For native testing use `sh scripts/simulator.sh` and the [debug setup instructions](../SpendMeld-Setup.md#connect-a-debug-app-to-your-computer) before building. Native HTTPS remains mandatory. Keep the developer CA out of release resources. Test a real build separately.

## From checkout to a phone

1. For staging tests, start the web stack from the root README. Deploy a separate staging instance with a valid HTTPS domain, TLS at the edge and APP_ORIGIN equal to that public web origin. Verify sign-in in a browser. A phone’s localhost refers to the phone itself.
2. Install Node 26 and the [Capacitor prerequisites](https://capacitorjs.com/docs/getting-started/environment-setup). On a Mac use Android Studio with JDK 21 and SDK 37 for Android. Use current Xcode with an installed simulator for iOS.
3. Run from the repository root. The privacy text is public. Use your own contact information.

```sh
npm ci --ignore-scripts
export VITE_PRIVACY_CONTACT=support@example.org
export VITE_PRIVACY_DETAILS="Replace with the operator, hosting, retention and support disclosures."
npm run mobile:sync
npm run android -w @outlay/application
npm run ios -w @outlay/application
```

Open only the IDE you need. The sync command builds the web bundle, copies it into both projects and regenerates plugin wiring. Run it again after changing UI, environment or plugins. The native project folders already exist. Do not run cap add on them again. Generated assets and dependency symlinks are intentionally excluded from Git. All VITE variables are public build inputs. Never put database credentials, API secrets or signing keys in them.

4. Choose an emulator, simulator or connected device in the IDE and press Run. For a local Android debug APK after sync, run the following commands.

```sh
cd application/android
./gradlew :app:assembleDebug
adb install -r app/build/outputs/apk/debug/app-debug.apk
```

5. Use two test accounts on separate devices. Check sign-in, group invites, all split types, partial repayment, rejected repayments, offline failure and reconnect, CSV sharing, text scaling, safe areas and account deletion. Verify a release build against staging before switching to production.

## Native behavior

- In connected mode, CapacitorHttp sends requests to the HTTPS origin supplied at startup. Choose a domain or IP address with a trusted matching certificate and omit /api. Google authentication uses the system browser and a short-lived return code. Native sessions are opaque bearer tokens kept in process memory. Closing the process requires another login. The web version uses HTTP-only cookies. Native requests never authenticate with browser cookies.
- The share sheet receives a temporary report, QR image or encrypted backup under the app cache. Files are removed after the share operation. Check canceled shares and interrupted flows on real devices. Connected mode requires internet. Server records are kept separate from offline data.
- Offline mode keeps all currency ledgers in one encrypted IndexedDB record. Create and test an encrypted backup in Account settings before clearing data. Store the passphrase separately. Local groups use device-only names. Switch via Lock vault then Change workspace. There is no automated import or sync between modes. Keep older API versions compatible with installed apps. Test updates on top of an older build with the same identifier and signing identity.
- The launcher and splash assets use the SpendMeld mark. Regenerate with CHROME_PATH set to a Chromium executable and node scripts/icons.mjs. Select your own brand and unique identifier before uploading. See [Android and Google Play](PLAY_STORE.md) and [iOS](IOS.md).
