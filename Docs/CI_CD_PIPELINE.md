# CI and publishing

Automatic jobs follow the changed paths. [Application CI](../.github/workflows/ci.yml), [website deployment](../.github/workflows/website-deploy.yml) and [manual Docker Hub publishing](../.github/workflows/dockerhub.yml) are separate. GitHub keeps older runs in Actions history.

| Changes on main | What runs |
| --- | --- |
| `website/**` or `.github/workflows/website-deploy.yml` | Upload the static site, then deploy that artifact to GitHub Pages |
| `application/**` | Flutter checks, Android, iOS and a GitHub prerelease |
| Encrypted group SQL, shared Dart engine, sync web client or related [paths](../.github/ci/changes.py) | Extra job in Application CI using temporary PostgreSQL, Dart and two isolated browser vaults. No hosted project deployment |
| `apps/api/**` | API checks, database tests, CodeQL and API, database and backup image scans |
| `apps/web/**` | Frontend checks, browser tests, CodeQL and frontend image scan |
| Root npm manifests, lockfile, Compose and shared Node configuration | Both Node workspaces |
| `Docs/**` or README only | No automatic workflow |
| Stable version tag | Full CI and protected production release process |

Changes spanning multiple folders select the union of their jobs. The web client imports `apps/api/src/contracts.ts` and `money.ts`, so either shared file selects both workspaces. For other scripts, deployment files and Flutter tooling see the [path rules](../.github/ci/changes.py). CI configuration edits run routing tests. Pull requests to main run applicable checks without publishing. The website deploys only on pushes to main that change the site or its own workflow, or a manual main dispatch.

```mermaid
flowchart TD
  P[Push to main] --> Site{Website changed?}
  Site -->|Yes| Pages[Upload then deploy Pages]
  P --> Paths{CI paths changed?}
  Paths -->|Yes| Select[Detect affected components]
  Select -->|API| API[API and PostgreSQL]
  Select -->|Frontend| Web[Frontend and browser tests]
  Select -->|Mobile| Native[Android and iOS]
  API --> Security[Selected image scans and CodeQL]
  Web --> Security
  Security --> Gate{Application changed and selected jobs passed?}
  Native --> Gate
  Gate -->|Yes| Release[GitHub prerelease]
```

## What CI verifies

The API job checks Node 22 and PostgreSQL 16, credentials, migration replay, schema output and backup recovery. Frontend tests use Compose with Node 26 and PostgreSQL 19 as a browser fixture. The container backup drill runs when both Node workspaces are selected. Each selected workspace runs npm audit, lint, type checking and a build. Trivy scans the affected containers.

Mobile checks include Dart formatting, static analysis, Flutter unit, widget and connected tests, Android lint and package builds, CocoaPods, Xcode, Simulator and unsigned iPhone validation. The connected tests start the API and database as fixtures without building the web image. They do not run a separate backend pipeline.

Each push to main has an independent run. Updated pull requests cancel superseded checks. A failed selected job blocks app publication. Only the release job has repository contents write access. Keep signing secrets in the protected mobile-release environment. See the [release runbook](RELEASE_PROCESS.md).

Use **Actions → CI → Run workflow** on main to check all application components without publishing, or select an existing stable tag for a release retry. Test path selection locally with `python3 -B -m unittest discover -s .github/ci`.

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
