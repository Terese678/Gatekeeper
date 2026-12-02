import "dotenv/config";

export const PORT = 3000;
export const connection = { host: "localhost", port: 6379 };

// MySQL 8 logs in with caching_sha2_password, and the mysql2 driver will not
// fetch the server's public key over a plain connection unless told to.
// Allowed here because the database is a local container; a hosted database
// would use TLS (the ssl option) instead.
export const MYSQL = {
  host: "localhost", port: 3307, user: "root", password: "demo", database: "triage",
  allowPublicKeyRetrieval: true
};

// Demo tenants only. In a real system these live in a database,
// with the secrets kept in a vault.
export const tenants = {
  acme: { apiKey: "key_acme", secret: process.env.ACME_SECRET || "acme_demo_secret" },
  globex: { apiKey: "key_globex", secret: process.env.GLOBEX_SECRET || "globex_demo_secret" }
};