import mysql from "mysql2/promise";
import { MYSQL } from "./config.js";

export const db = mysql.createPool(MYSQL);

export async function initDb() {
  await db.query(`CREATE TABLE IF NOT EXISTS events (
    id INT AUTO_INCREMENT PRIMARY KEY,
    tenant_id VARCHAR(32) NOT NULL,
    event_id VARCHAR(64) NOT NULL,
    type VARCHAR(32),
    merchant_id VARCHAR(64),
    risk VARCHAR(8),
    reason VARCHAR(255),
    action VARCHAR(16),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uniq_event (tenant_id, event_id),
    INDEX idx_tenant_created (tenant_id, created_at)
  )`);
}