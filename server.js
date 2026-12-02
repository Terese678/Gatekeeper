import express from "express";
import { Queue } from "bullmq";
import { z } from "zod";
import { PORT, connection, tenants } from "./config.js";
import { verify } from "./sign.js";
import { db, initDb } from "./db.js";
import testRoutes from "./test.js";

await initDb();

// enableOfflineQueue false: if Redis is down we fail fast and return 503
const queue = new Queue("triage", {
  connection: { ...connection, enableOfflineQueue: false },
  defaultJobOptions: { attempts: 3, backoff: { type: "exponential", delay: 1000 }, removeOnComplete: 200, removeOnFail: 200 }
});

const eventSchema = z.object({
  eventId: z.string().regex(/^[\w-]{1,64}$/),
  merchantId: z.string().max(64),
  type: z.enum(["chargeback", "refund_spike", "support_message"]),
  amount: z.number().nonnegative().optional(),
  chargebackRate: z.number().nonnegative().optional(),
  message: z.string().max(1000).optional()
}).strict(); // unknown fields are rejected

// Rate limit: 30 webhook calls per tenant per minute.
// Counts are kept in memory, which is fine for one server. With several
// servers the counts would not be shared, so Redis would hold them instead.
const hits = {};
const limited = (t) => (hits[t] = [...(hits[t] || []).filter((x) => Date.now() - x < 60000), Date.now()]).length > 30;

const app = express();
app.use(express.static("public"));

app.post("/webhook", express.raw({ type: "*/*", limit: "10kb" }), async (req, res) => {
  // who is calling? the tenant comes from the key, not from the body
  const tenant = Object.keys(tenants).find((t) => tenants[t].apiKey === req.get("x-api-key"));
  if (!tenant) return res.status(401).json({ error: "unknown api key" });
  if (limited(tenant)) return res.status(429).json({ error: "slow down" });

  // is it fresh and really signed by them?
  const ts = Number(req.get("x-timestamp"));
  const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
  if (!ts || Math.abs(Date.now() / 1000 - ts) > 300) return res.status(401).json({ error: "stale timestamp" });
  if (!verify(tenants[tenant].secret, ts, raw, req.get("x-signature"))) return res.status(401).json({ error: "bad signature" });

  // is the payload the right shape?
  let event;
  try { event = eventSchema.parse(JSON.parse(raw)); } catch { return res.status(400).json({ error: "invalid payload" }); }

  // Same event id means same job id, so a duplicate delivery is ignored.
  // If Redis is down the sender gets a 503 and retries later.
  try {
    const id = `${tenant}_${event.eventId}`;
    if (await queue.getJob(id)) return res.json({ duplicate: true });
    await queue.add("triage", { tenant, event }, { jobId: id });
    res.sendStatus(202);
  } catch { res.sendStatus(503); } // Redis unreachable
});

// Dashboard API. No login on these routes because this is a local demo;
// anything exposed publicly would need authentication in front of it.
app.get("/api/jobs", async (_req, res) => {
  const jobs = (await queue.getJobs(["waiting", "active", "delayed", "completed", "failed"], 0, 29)).filter(Boolean);
  const rows = await Promise.all(jobs.map(async (j) => ({
    id: j.id, ts: j.timestamp, state: await j.getState(), tenant: j.data.tenant,
    type: j.data.event.type, attempts: j.attemptsMade, error: j.failedReason
  })));
  res.json({ counts: await queue.getJobCounts(), jobs: rows.sort((a, b) => b.ts - a.ts) });
});

app.get("/api/events", async (req, res) => {
  const t = req.query.tenant || ""; // empty means all tenants
  const [rows] = await db.query("SELECT * FROM events WHERE (? = '' OR tenant_id = ?) ORDER BY id DESC LIMIT 30", [t, t]);
  res.json(rows);
});

app.post("/api/retry/:id", async (req, res) => {
  const job = await queue.getJob(req.params.id);
  if (!job) return res.sendStatus(404);
  await job.retry();
  res.sendStatus(200);
});

app.use("/api", testRoutes);

app.listen(PORT, () => console.log(`dashboard on http://localhost:${PORT}`));