# Release runbook

## Preview builds

Every push to main touching `application/` produces one public GitHub prerelease after all checks pass. CI checks the full push range, including additions, edits, moves and deletions. No special commit message or manual tag is needed. PRs, manual checks on main and pushes confined to other folders do not publish previews.

The tag uses the Flutter version and GitHub run ID, for example `v0.5.0-preview.51521749358`. Consecutive pushes can use the same pubspec version. Reruns keep the same tag and cannot overwrite a published build. The production tag process below still checks versions across the monorepo.

Preview assets include the APK, AAB, Xcode Simulator ZIP and SHA256SUMS.txt. The Android app uses a separate application identifier and a temporary key. Use test data only. Uninstall before replacing it, which erases local records. Never upload this AAB to a store. See [iOS instructions](IOS.md) for the simulator. Preview jobs receive no production signing credentials.

### When a Mac is unavailable

The first attempt uses the GitHub-hosted Intel pool. If a Mac job never acquires a runner, open the failed job and rerun it. The workflow selects `macos-latest` on a retry. Check the job summary for the simulator architectures. The build and checksum gates remain mandatory on every attempt.

## Protect signing material first

Create a GitHub Actions environment named **mobile-release**. Limit deployments to protected version tags, restrict tag creation to maintainers and require independent approval. Review the exact commit, workflow, Gradle and Xcode scripts before granting access. Use environment secrets for private values. Never put signing files, encoded values, passwords or real financial fixtures in Git, issues or logs. Base64 is a transport encoding. Keep a separate encrypted recovery copy of each long-lived key.

| Environment secret | Contents |
| --- | --- |
| ANDROID_KEYSTORE_BASE64 | Base64 of the Android upload keystore, one line |
| ANDROID_KEYSTORE_PASSWORD | Store password |
| ANDROID_KEY_ALIAS | Existing signing alias |
| ANDROID_KEY_PASSWORD | Private key password |
| IOS_P12_BASE64 | Base64 of the Apple Distribution identity exported with its private key |
| IOS_P12_PASSWORD | Nonempty export password |
| IOS_PROFILE_BASE64 | Base64 App Store provisioning profile matching the certificate, team and com.spendmeld.app |
| ASC_KEY_ID | App Store Connect API key identifier |
| ASC_ISSUER_ID | Team key issuer UUID |
| ASC_PRIVATE_KEY_BASE64 | Base64 of the corresponding private .p8 key |

Use a trusted workstation and a password manager. For example, pipe `base64 < upload.jks | tr -d '\n' | gh secret set ANDROID_KEYSTORE_BASE64 --env mobile-release` in the repository. Use the same pattern for other files. Enter passwords through the secrets UI. Check expiry and rotate compromised credentials immediately.

| Repository variable | Behavior |
| --- | --- |
| API_URL | Optional public HTTPS workspace origin without a path. Leave empty for user selection |
| REQUIRE_IOS | Set to true to require a signed IPA. Otherwise omitting all Apple signing credentials permits Android distribution after unsigned iOS validation |
| TESTFLIGHT | Set to true to require Apple signing and upload to App Store Connect. Provide all ASC secrets |

Android signing is mandatory. Follow [Play Store setup](PLAY_STORE.md). For Apple distribution enroll in the Apple Developer Program, register the bundle identifier, create the App Store Connect record, accept agreements and create the distribution certificate and matching App Store profile. Export the identity from Keychain Access. For automated upload use a team API key authorized to upload builds. The runner uses a temporary keychain and removes the imported profile. A partial signing configuration fails the run.

## Promote a reviewed commit

1. Update application/pubspec.yaml to a stable version with a fresh positive build number, for example 1.0.0+6. Match the root, API and web package versions, refresh package-lock.json and update the mobile license screen. Never reuse an uploaded build number.
2. Follow the repository’s main branch rules. Check the consolidated CI run on the intended commit, test installation and upgrades, confirm the configured API origin and perform the [device checklist](MOBILE_BUILD_GUIDE.md).
3. On an updated main checkout use the following commands only when ready to distribute.

```sh
bash scripts/release-version.sh v1.0.0
git tag -a v1.0.0 -m "SpendMeld 1.0.0"
git push origin refs/tags/v1.0.0
```

```mermaid
flowchart TD
  Tag[Stable version tag] --> Check[Match versions and main ancestry]
  Check --> CI[Server, web and Flutter validation]
  CI --> Android[Signed APK and AAB]
  CI --> IOS{Apple signing configured?}
  IOS -->|Yes| IPA[Export and verify IPA]
  IPA --> Upload[Optional App Store Connect upload]
  IOS -->|Optional and absent| Unsigned[Validate device and package simulator]
  Android --> Gate[Check expected files and SHA-256]
  Upload --> Gate
  Unsigned --> Gate
  Gate --> Draft[Draft with generated release notes]
  Draft --> Publish[Publish GitHub Release]
```

Expected assets are SpendMeld-v1.0.0-android.apk, SpendMeld-v1.0.0-android.aab, SHA256SUMS.txt and either the signed SpendMeld-v1.0.0-ios.ipa for App Store Connect or SpendMeld-v1.0.0-ios-simulator.zip for testing on a Mac. Download all listed assets into a clean folder and run `sha256sum -c SHA256SUMS.txt` on Linux or `shasum -a 256 -c SHA256SUMS.txt` on macOS. For one file compare its digest with its line in the manifest. Obtain the manifest from the official release.

For production dispatch, select an existing stable tag. A manual run on main only checks the build. Retry transient failures using the failed jobs. Inspect any unpublished draft before retrying and never overwrite a published release. If App Store Connect has accepted a build, avoid uploading it again. Apple processing, beta tester access, privacy disclosures, export compliance and store review remain separate. Publish the approved invitation or listing in the README when available. For code fixes use a new version, build number and tag.

## Android SMS edition

Each Android build produces both standard and SMS editions with matching signatures within the run. The standard APK and bundle keep the original names and exclude SMS permissions. The optional `-android-sms.apk` and `-android-sms.aab` use the same package ID, version and signing key. They are alternative builds. Pick only one for a given store version. Both are included in the checksum list.

For a local release build, set `SPENDMELD_BANK_SMS=1` only for the SMS build, for example `SPENDMELD_BANK_SMS=1 flutter build appbundle --release` in `application/`. The release manifest overlay adds READ_SMS. Standard builds omit it. Use a permitted installer and approved distribution channel. Do not disable Play Protect. A GitHub preview is not a Google Play approval.
