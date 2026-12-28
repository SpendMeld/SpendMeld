"""Select CI jobs without exposing changed filenames to a shell or Actions outputs."""
import json
import os
from pathlib import Path
import re
import subprocess


def select(paths, full=False):
    api = web = mobile = full
    sync = full
    application = False
    for path in paths:
        if path.startswith(("deploy/supabase/", "deploy/relay/", "application/lib/sync/", "application/tool/")) or path in {
            ".github/ci/check-sync.sh", "scripts/sync-browser.mjs",
            "apps/web/src/cloudGroups.tsx", "apps/web/vite.config.ts", "apps/web/src/local.ts",
            "application/lib/data/money.dart", "application/lib/screens/shared_groups.dart",
            "application/pubspec.yaml", "application/pubspec.lock"
        }:
            sync = True
        if path.startswith(("deploy/supabase/", "deploy/relay/")):
            continue
        if path.startswith("application/"):
            application = mobile = True
        elif path.startswith(".github/actions/flutter/") or path in {
            ".github/ci/mobile.yaml", "scripts/build-android.sh", "scripts/sign-ios.sh", "scripts/release-version.sh"
        }:
            mobile = True
        elif path.startswith("apps/api/"):
            api = True
            # The frontend imports both files directly from the API workspace.
            if path in {"apps/api/src/money.ts", "apps/api/src/contracts.ts"}:
                web = True
        elif path.startswith("apps/web/") or path in {
            "deploy/nginx.conf", "scripts/browser.mjs", "scripts/device.mjs", "scripts/phone.mjs"
        }:
            web = True
        elif path.startswith(("deploy/", "scripts/schema")) or path in {
            "scripts/configure-db.sh", "scripts/configure-sms.sh",
            "scripts/restore-backup.sh", "scripts/backup-cron.sh", "scripts/setup-backups.sh"
        }:
            api = True
        elif path in {
            "package.json", "package-lock.json", "biome.json", ".nvmrc", ".dockerignore",
            ".env.example", ".env.prod.example", "compose.yaml", "compose.prod.yaml",
            "scripts/ci-backup.sh", "scripts/backup-browser.mjs", "scripts/setup.sh"
        }:
            api = web = True
    services = (["api", "db", "backup"] if api else []) + (["web"] if web else [])
    return dict(sync=sync, api=api, web=web, mobile=mobile, application=application, services=services)


def changed_paths(event, sha, before):
    if event == "pull_request":
        # The checked-out PR merge commit has the base as its first parent.
        args = ["diff", "--name-only", "--no-renames", "-z", sha + "^1", sha]
    else:
        revision = sha if before and not before.strip("0") else f"{before}..{sha}"
        args = ["log", "--format=", "--name-only", "--no-renames", "-z",
                "--first-parent", "--diff-merges=first-parent", revision]
    return subprocess.check_output(["git", *args]).decode(errors="replace").split("\0")


def main():
    event = os.environ["GITHUB_EVENT_NAME"]
    ref = os.environ["GITHUB_REF"]
    full = event == "workflow_dispatch" or ref.startswith("refs/tags/")
    paths = [] if full else changed_paths(event, os.environ["GITHUB_SHA"], os.getenv("BEFORE"))
    result = select(paths, full)
    with open(os.environ["GITHUB_OUTPUT"], "a", encoding="utf-8") as output:
        for key, value in result.items():
            print(f"{key}={json.dumps(value)}", file=output)
        if event == "push" and ref == "refs/heads/main" and result["application"]:
            manifest = Path("application/pubspec.yaml").read_text(encoding="utf-8")
            version = re.search(r"^version:\s*([0-9]+\.[0-9]+\.[0-9]+)(?:\+\d+)?\s*$", manifest, re.M)
            if not version:
                raise ValueError("Expected a stable Flutter version")
            print(f"preview_tag=v{version[1]}-preview.{os.environ['GITHUB_RUN_ID']}", file=output)
    print("Selected jobs", result)


if __name__ == "__main__":
    main()
