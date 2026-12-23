# Contributing to SpendMeld

Use Node 26, a disposable local database and short feature branches. Start with the root README. Before opening a pull request, run npm run format, npm run lint, npm run typecheck, npm test, npm run build and the database integration suite. Include a reproduction and regression test for a bug. Explain any migration, user-visible behavior and privacy implications. Use fabricated data in screenshots.

Add a new numbered SQL file for each schema change and review runtime role grants. Include money conservation and cross-account rejection tests for ledger changes. Check mobile sync after changing the frontend. Never commit environment files, production data, signing keys, generated native web assets or dependency directories.

Submit security issues privately as described in SECURITY.md. Contributions are provided under the MIT license. Third-party dependencies, Gradle wrapper and platform templates remain subject to their respective licenses.
