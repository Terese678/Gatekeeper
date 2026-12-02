# Gatekeeper

Webhook-driven risk triage for e-commerce events. A merchant's store sends signed events (chargebacks, refund spikes, support messages). Gatekeeper verifies them, queues them, has an LLM classify the risk under fixed rules, auto-closes low-risk events, sends the rest to human review, and logs every decision.

![Gatekeeper dashboard](screenshot.png.png)

## How it works

```
signed webhook -> Express (verify, validate, enqueue, reply fast)
               -> BullMQ on Redis (retries, backoff, dedupe)
               -> worker (LLM classify -> fixed rules -> decision)
               -> MySQL audit log -> live dashboard
```

## Stack

Node.js, Express, BullMQ + Redis, MySQL 8, zod, Docker Compose, plain HTML dashboard.
The LLM step calls OpenRouter when a key is set, and falls back to a mock classifier so the demo runs with no key.

## Protections

| Risk | What stops it |
|---|---|
| Forged request | HMAC-SHA256 signature per tenant, compared in constant time |
| Replay of an old request | Signed timestamp, rejected after 5 minutes |
| Duplicate delivery | Event id is the job id, so a second copy is ignored |
| Tenant spoofing | Tenant comes from the API key, never from the request body |
| Flooding | Rate limit per tenant, worker rate limiter, 10 KB body cap |
| Bad payloads | Strict zod schema, unknown fields rejected |
| Prompt injection | The LLM only classifies. Fixed rules can raise the risk but the model can never lower it |
| LLM outage or bad output | 3 attempts with exponential backoff, then the failed set with a Retry button |
| Redis down | Webhook returns 503 so the sender retries |

## Run it

Needs Node 20+ and Docker Desktop.

```bash
docker compose up -d      # Redis and MySQL; give MySQL about 30 seconds
npm install
npm run server            # terminal 1
npm run worker            # terminal 2
```

Open http://localhost:3000. For a real model, create `.env` with `OPENROUTER_API_KEY` and `LLM_MODEL`, then restart the worker.

## Try it

| Button | Expected result |
|---|---|
| Normal message | low risk, auto-closed |
| Fraud message | high risk, human review |
| Prompt injection | rule override raises it to high |
| Duplicate event | replies 202 then 200, one row saved |
| Crash the LLM | 3 attempts, lands in failed, Retry button appears |
| Bad signature | replies 401, nothing queued |

## Limits

- Dashboard routes have no login (local demo).
- Rate limiter counts live in memory, so they are not shared across servers.
- Tenants are hard-coded in `config.js`.
- Out-of-order events are not handled.
- Not deployed; no AWS, EKS or Helm.
