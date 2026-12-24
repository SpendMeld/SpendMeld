# CI and publishing

SpendMeld has [one automatic workflow](../.github/workflows/ci.yml) and [one manual Docker Hub workflow](../.github/workflows/dockerhub.yml). GitHub shows individual jobs inside a single run. Older workflow runs remain in Actions history.

```mermaid
flowchart TD
  Trigger[PR to main, main push, tag or manual run] --> Tests[API, database and browser tests]
  Trigger --> Security[Audit, CodeQL and image scans]
  Trigger --> Native[Flutter, Android and iOS]
  Tests --> Gate{All checks passed?}
  Security --> Gate
  Native --> Gate
  Gate -->|No| Stop[Block publication]
  Gate -->|Ordinary change| Done[Checks complete]
  Gate -->|Main push touching application/| Preview[GitHub prerelease]
  Gate -->|Validated stable tag| Sign[Protected mobile signing]
  Sign --> Verify[Verify signatures, archives and checksums]
  Verify --> Publish[GitHub Release]
```

## What runs automatically

- The test job audits npm dependencies, runs lint, type checking, unit tests and compilation, then checks migration replay, application-role access, the schema snapshot and backup recovery with Node 22 and PostgreSQL 16.
- Compose exercises the Node 26 and PostgreSQL 19 stack, browser interactions, offline behavior, mobile layouts and backup service. Inspect the synthetic Collect screenshots in run artifacts when diagnosing rendering changes.
- Security scans the API, frontend, database and backup images in parallel with Trivy. CodeQL analyzes JavaScript and TypeScript. Only the analysis job has security event write access.
- Linux checks Dart formatting, analyzer results, Flutter unit, widget and connected tests, debug APK and lint. Outside tag runs, a temporary key also exercises APK and AAB release builds. macOS checks CocoaPods and Xcode, builds for Simulator and validates the unsigned device build.
- Updated PRs cancel superseded runs. Each push to main has an independent run so queued mobile changes are retained. A failed required job blocks distribution. Only the publish job can write repository contents. Signing secrets belong in the protected mobile-release environment. See the [release runbook](RELEASE_PROCESS.md).

Use **Actions → CI → Run workflow** on main for checks or select an existing stable tag for a release retry. GitHub Releases holds downloadable app files. GitHub Packages is unused.

## Manual Docker Hub publishing

1. Create repositories named `spendmeld-api` and `spendmeld-fe` in the Docker Hub account that will own the images. Create an access token with read and write access and no delete access.
2. Create the **dockerhub** environment under GitHub repository settings. Restrict deployments to main and configure approval if needed. Add environment secrets `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN`. Use the account username as the namespace.
3. Confirm CI passed on the intended main commit. Choose **Actions → Publish API and frontend to Docker Hub → Run workflow → main**. The workflow builds both Linux images from the repository root before logging in. It pushes only commit tags. It never updates a floating latest tag or deploys a container.
4. Verify both tags in Docker Hub before deploying either image. If a push fails midway, one tag may already exist. Inspect both digests before retrying. Use the same full commit ID for both services.

```sh
docker pull "$DOCKERHUB_USERNAME/spendmeld-api:$(git rev-parse HEAD)"
docker pull "$DOCKERHUB_USERNAME/spendmeld-fe:$(git rev-parse HEAD)"
```

To revoke access, revoke the Docker Hub token and remove the environment secret. Routine pushes and release tags never start this workflow.
