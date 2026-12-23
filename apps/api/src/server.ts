import { startInbox } from "./sms.js";
import { app } from "./app.js";
import { db } from "./db.js";
import { postDue } from "./schedules.js";
const inbox = startInbox();
const server = app.listen(Number(process.env.PORT ?? 3000), process.env.HOST ?? "127.0.0.1", () =>
  console.info("SpendMeld listening"),
);
server.requestTimeout = 15000;
server.headersTimeout = 10000;
setInterval(() => {
  db.query(
    "DELETE FROM phone_challenges WHERE expires<=now(); DELETE FROM login_flows WHERE expires<=now(); DELETE FROM mobile_codes WHERE expires<=now(); DELETE FROM invitations WHERE expires<=now(); DELETE FROM sessions WHERE expires<=now(); DELETE FROM limits WHERE expires<=now(); DELETE FROM invites WHERE expires<=now()",
  ).catch(() => console.error("Cleanup failed"));
}, 900000).unref();
for (const signal of ["SIGTERM", "SIGINT"])
  process.once(signal, () => {
    setTimeout(() => process.exit(1), 15000).unref();
    inbox?.close();
    server.close(async () => {
      await db.end();
    });
  });
function tick() {
  postDue().catch(() => console.error("Monthly posting failed"));
}
tick();
setInterval(tick, 60000).unref();
