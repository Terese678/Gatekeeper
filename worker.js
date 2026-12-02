import { Worker } from "bullmq";
import { connection } from "./config.js";
import { db, initDb } from "./db.js";
import { classify } from "./classify.js";
import { applyRules } from "./rules.js";

await initDb();

const worker = new Worker("triage", async (job) => {
  const { tenant, event } = job.data; // tenant came from the API key, never from the body
  const ai = await classify(event);
  const risk = applyRules(event, ai.risk);
  const action = risk === "low" ? "auto_closed" : "human_review";
  const reason = risk === ai.risk ? ai.reason : `${ai.reason} | rule override ${ai.risk} -> ${risk}`;

  // upsert: if a crashed job runs again, it updates the row instead of duplicating it
  await db.query(
    `INSERT INTO events (tenant_id, event_id, type, merchant_id, risk, reason, action)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE risk = VALUES(risk), reason = VALUES(reason), action = VALUES(action)`,
    [tenant, event.eventId, event.type, event.merchantId, risk, reason.slice(0, 255), action]
  );
  return { risk, action };
}, { connection, concurrency: 5, limiter: { max: 10, duration: 1000 } }); // max 10 jobs/sec

worker.on("completed", (j) => console.log("done  ", j.id));
worker.on("failed", (j, e) => console.log("failed", j?.id, e.message));
console.log("worker ready");