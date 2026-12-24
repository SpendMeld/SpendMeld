# Continuous integration

```mermaid
flowchart TD
  PR[PR or push to main] --> Node[Node and PostgreSQL matrix]
  PR --> Stack[Compose and browser flows]
  PR --> Flutter[Locked Flutter dependencies]
  PR --> Security[Audit, Trivy and CodeQL]
  Flutter --> Linux[Format, analyze and test]
  Flutter --> Mac[Xcode and CocoaPods]
  Linux --> Connected[Connected API tests]
  Connected --> Android[Android debug APK and lint]
  Mac --> Apple[Simulator and unsigned device build]
  Node --> Review[Review results]
  Stack --> Review
  Android --> Review
  Apple --> Review
  Security --> Review
```

[CI](../.github/workflows/ci.yml) verifies TypeScript, migrations, schema, integration and backup recovery. The Compose job uses synthetic fixtures and saves Collect previews for five days. [Flutter](../.github/workflows/mobile.yml) runs on Linux and macOS. npm and pub caches reduce downloads. New commits cancel stale checks for the same ref. [Security](../.github/workflows/security.yml) also runs weekly.

PR checks do not require signing credentials. Review failed jobs at the first failing step. A cancelled sibling is unverified. Reproduce with [local development](LOCAL_DEVELOPMENT.md) and [mobile builds](MOBILE_BUILD_GUIDE.md). Tag releases call CI and Flutter again. Only the final publication job receives repository write access in [release.yml](../.github/workflows/release.yml).

On pull requests the Linux runner also exercises the release APK and bundle scripts with a fresh two-day test identity. These outputs are checked and discarded. They never enter the release job. The signed distribution workflow uses the separate protected environment.
