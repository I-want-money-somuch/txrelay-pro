// ============================================================
// TxRelay Pro – 数据库迁移
// ============================================================

import { getDb } from './connection.js';

const MIGRATIONS = [
  {
    version: 1,
    name: 'create_users_and_keys',
    up: `
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        email TEXT UNIQUE NOT NULL,
        tier TEXT NOT NULL DEFAULT 'free',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1
      );

      CREATE TABLE IF NOT EXISTS api_keys (
        id TEXT PRIMARY KEY,
        key_hash TEXT UNIQUE NOT NULL,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        tier TEXT NOT NULL DEFAULT 'free',
        created_at INTEGER NOT NULL,
        expires_at INTEGER,
        is_active INTEGER NOT NULL DEFAULT 1,
        last_used_at INTEGER
      );

      CREATE INDEX IF NOT EXISTS idx_api_keys_user ON api_keys(user_id);
      CREATE INDEX IF NOT EXISTS idx_api_keys_hash ON api_keys(key_hash);
    `,
  },
  {
    version: 2,
    name: 'create_transactions',
    up: `
      CREATE TABLE IF NOT EXISTS transactions (
        id TEXT PRIMARY KEY,
        api_key_id TEXT NOT NULL REFERENCES api_keys(id),
        user_id TEXT NOT NULL REFERENCES users(id),
        chain TEXT NOT NULL,
        tx_hash TEXT,
        bundle_hash TEXT,
        target_address TEXT NOT NULL,
        value TEXT DEFAULT '0',
        gas_estimate TEXT,
        gas_used TEXT,
        relayed_via TEXT DEFAULT 'public',
        mev_protected INTEGER DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending',
        error_message TEXT,
        fee TEXT DEFAULT '0',
        created_at INTEGER NOT NULL,
        confirmed_at INTEGER
      );

      CREATE INDEX IF NOT EXISTS idx_tx_api_key ON transactions(api_key_id);
      CREATE INDEX IF NOT EXISTS idx_tx_user ON transactions(user_id);
      CREATE INDEX IF NOT EXISTS idx_tx_status ON transactions(status);
      CREATE INDEX IF NOT EXISTS idx_tx_created ON transactions(created_at);
    `,
  },
  {
    version: 3,
    name: 'create_billing',
    up: `
      CREATE TABLE IF NOT EXISTS subscriptions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id),
        tier TEXT NOT NULL,
        stripe_subscription_id TEXT,
        stripe_customer_id TEXT,
        status TEXT NOT NULL DEFAULT 'active',
        current_period_start INTEGER,
        current_period_end INTEGER,
        created_at INTEGER NOT NULL,
        canceled_at INTEGER
      );

      CREATE TABLE IF NOT EXISTS invoices (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id),
        subscription_id TEXT REFERENCES subscriptions(id),
        stripe_invoice_id TEXT,
        amount TEXT NOT NULL,
        currency TEXT DEFAULT 'usd',
        status TEXT NOT NULL DEFAULT 'pending',
        paid_at INTEGER,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS usage_records (
        id TEXT PRIMARY KEY,
        api_key_id TEXT NOT NULL REFERENCES api_keys(id),
        user_id TEXT NOT NULL REFERENCES users(id),
        date TEXT NOT NULL,
        tx_count INTEGER NOT NULL DEFAULT 0,
        successful_tx INTEGER NOT NULL DEFAULT 0,
        failed_tx INTEGER NOT NULL DEFAULT 0,
        total_gas TEXT DEFAULT '0',
        mev_protected_count INTEGER NOT NULL DEFAULT 0,
        updated_at INTEGER NOT NULL,
        UNIQUE(api_key_id, date)
      );

      CREATE INDEX IF NOT EXISTS idx_usage_date ON usage_records(date);
      CREATE INDEX IF NOT EXISTS idx_usage_user ON usage_records(user_id);
    `,
  },
  {
    version: 4,
    name: 'create_relayer_nodes',
    up: `
      CREATE TABLE IF NOT EXISTS relayer_nodes (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        address TEXT UNIQUE NOT NULL,
        chain TEXT NOT NULL,
        rpc_url TEXT NOT NULL,
        is_active INTEGER NOT NULL DEFAULT 1,
        total_relayed INTEGER DEFAULT 0,
        success_rate REAL DEFAULT 1.0,
        last_heartbeat INTEGER,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS webhook_configs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id),
        url TEXT NOT NULL,
        events TEXT NOT NULL DEFAULT '["tx.confirmed","tx.failed"]',
        secret TEXT,
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL
      );
    `,
  },
  {
    version: 5,
    name: 'create_telegram_configs',
    up: `
      CREATE TABLE IF NOT EXISTS telegram_configs (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id),
        chat_id TEXT NOT NULL,
        notifications TEXT NOT NULL DEFAULT '["tx.confirmed","tx.failed","mev.alert"]',
        is_active INTEGER NOT NULL DEFAULT 1,
        created_at INTEGER NOT NULL
      );

      CREATE TABLE IF NOT EXISTS audit_logs (
        id TEXT PRIMARY KEY,
        user_id TEXT,
        action TEXT NOT NULL,
        details TEXT,
        ip_address TEXT,
        created_at INTEGER NOT NULL
      );

      CREATE INDEX IF NOT EXISTS idx_audit_user ON audit_logs(user_id);
      CREATE INDEX IF NOT EXISTS idx_audit_action ON audit_logs(action);
    `,
  },
];

function getSchemaVersion(): number {
  const db = getDb();
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_version (
      version INTEGER PRIMARY KEY,
      applied_at INTEGER NOT NULL
    );
  `);
  const row = db.prepare('SELECT MAX(version) as version FROM schema_version').get() as any;
  return row?.version || 0;
}

export function runMigrations(): void {
  const db = getDb();
  const currentVersion = getSchemaVersion();

  console.log(`📋 当前数据库版本: v${currentVersion}`);

  const pending = MIGRATIONS.filter(m => m.version > currentVersion);

  if (pending.length === 0) {
    console.log('✅ 数据库已是最新');
    return;
  }

  for (const migration of pending) {
    console.log(`⬆️  执行迁移 v${migration.version}: ${migration.name}`);
    db.exec(migration.up);
    db.prepare('INSERT INTO schema_version (version, applied_at) VALUES (?, ?)').run(
      migration.version,
      Date.now(),
    );
    console.log(`✅ 迁移 v${migration.version} 完成`);
  }

  console.log(`🎉 数据库已升级到 v${getSchemaVersion()}`);
}
