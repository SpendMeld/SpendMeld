import os
from pathlib import Path
import subprocess
import tempfile
import unittest

from changes import select, changed_paths


class Routing(unittest.TestCase):
    def test_relay(self):
        schema = select(["deploy/supabase/groups.sql"])
        self.assertEqual(schema, select(["deploy/relay/server.mjs"]))
        self.assertTrue(schema["sync"])
        self.assertFalse(schema["mobile"] or schema["api"] or schema["web"])
        self.assertTrue(select(["application/lib/sync/codec.dart"])["sync"])
        self.assertTrue(select(["apps/web/src/cloudGroups.tsx"])["sync"])
        self.assertTrue(select([], full=True)["sync"])
        self.assertFalse(select(["apps/api/src/server.ts", "Docs/FAQ.md"])["sync"])

    def test_destinations(self):
        cases = [
            (["website/index.html", "Docs/API.md"], []),
            (["application/lib/main.dart"], ["mobile"]),
            (["apps/api/src/auth.ts"], ["api"]),
            (["apps/web/src/main.tsx"], ["web"]),
            (["apps/api/src/contracts.ts"], ["api", "web"]),
            (["package-lock.json"], ["api", "web"]),
            (["application/test/a.dart", "apps/web/src/main.tsx", "website/style.css"], ["mobile", "web"]),
            (["scripts/sign-ios.sh"], ["mobile"]),
        ]
        for paths, expected in cases:
            with self.subTest(paths=paths):
                result = select(paths)
                self.assertEqual({k for k in ("mobile", "web", "api") if result[k]}, set(expected))
                self.assertEqual(result["application"], any(p.startswith("application/") for p in paths))
        self.assertEqual(select(["apps/web/package.json"])["services"], ["web"])
        self.assertEqual(select(["application/test/example.dart"])["services"], [])
        self.assertEqual(select([], full=True)["services"], ["api", "db", "backup", "web"])

    def test_complete_push_and_pr(self):
        old = os.getcwd()
        with tempfile.TemporaryDirectory() as tmp:
            try:
                os.chdir(tmp)
                def git(*args):
                    return subprocess.check_output(["git", *args], text=True).strip()

                def save(path):
                    Path(path).parent.mkdir(parents=True, exist_ok=True)
                    Path(path).write_text("test", encoding="utf-8")
                    git("add", "-A")
                    git("commit", "-qm", "fixture")
                    return git("rev-parse", "HEAD")

                git("init", "-q")
                git("config", "user.name", "Test")
                git("config", "user.email", "test@example.org")
                base = save("README.md")
                first = save("application/lib/data file.dart")
                last = save("website/index.html")
                self.assertTrue(select(changed_paths("push", last, base))["mobile"])
                self.assertFalse(select(changed_paths("pull_request", last, first))["mobile"])
                Path("application/lib/data file.dart").unlink()
                head = save("apps/web/src/main.tsx")
                result = select(changed_paths("push", head, last))
                self.assertTrue(result["mobile"] and result["web"])
                self.assertFalse(result["api"])
            finally:
                os.chdir(old)
