import crypto from "crypto";

// signature = HMAC of "timestamp.body", so an old request can't be replayed later
export const sign = (secret, ts, body) =>
  crypto.createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");

export function verify(secret, ts, body, sig = "") {
  const a = Buffer.from(sign(secret, ts, body));
  const b = Buffer.from(sig);
  return a.length === b.length && crypto.timingSafeEqual(a, b); // constant-time compare
}