// ============================================================
// TxRelay Pro – 数据库连接层 (SQLite / PostgreSQL)
// ============================================================

import Database from 'better-sqlite3';
import path from 'node:path';
import fs from 'node:fs';

let db: Database.Database;

export function getDb(): Database.Database {
  if (!db) {
    const dbPath = process.env.DB_PATH || path.join(process.cwd(), 'data', 'txrelay.db');
    const dir = path.dirname(dbPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }

    db = new Database(dbPath);
    db.pragma('journal_mode = WAL');
    db.pragma('foreign_keys = ON');
    db.pragma('busy_timeout = 5000');

    console.log(`🗄️ 数据库已连接: ${dbPath}`);
  }
  return db;
}

export function closeDb(): void {
  if (db) {
    db.close();
    console.log('🗄️ 数据库已关闭');
  }
}
