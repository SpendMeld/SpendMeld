# Local development

From the repository root use Docker Compose v2 and a supported Node version from package.json. Use synthetic data.

```sh
docker compose config -q
docker compose up --build -d --wait
docker compose ps -a
curl -fsS http://localhost:8080/api/options
npm ci --ignore-scripts
npm run lint && npm run typecheck && npm test && npm run build
npm run offline -w @outlay/web
npm run device:test
```

Visit http://localhost:8080 with this exact host for browser writes. For phone fixtures use the inbox on localhost port 8025. The browser suite expects Chrome on Linux. Set CHROME_PATH to your executable if needed. For the Flutter debug app use http://10.0.2.2:8080 on the Android emulator or http://localhost:8080 in iOS Simulator.

Use docker compose down to stop the stack and keep its volumes. Avoid the volume removal flag on data you want to retain. See [setup](SpendMeld-Setup.md) for custom ports and [mobile builds](MOBILE_BUILD_GUIDE.md) for tests.
