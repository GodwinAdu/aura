/**
 * Storage utility — auto-detects PostgreSQL (production) vs local files (dev).
 *
 * If DATABASE_URL is set → uses PostgreSQL (persists on any hosting platform)
 * If not → uses kernova-data/ JSON files (local development only)
 *
 * Provides a simple key-value interface for settings, tokens, etc.
 */

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';

// Looked up on each use (not at import), so tests that switch to a temp folder never write here
const dataDir = () => join(process.cwd(), 'kernova-data');
const DATABASE_URL = process.env.DATABASE_URL;

// Lazy-loaded pg pool
let pool: any = null;
let dbInitialized = false;

async function getPool() {
  if (pool) return pool;
  if (!DATABASE_URL) return null;

  try {
    // Import pg — Next.js server components can use require via createRequire
    const { createRequire } = await import('module');
    const require = createRequire(join(process.cwd(), 'package.json'));
    const pg = require('pg');
    const Pool = pg.default?.Pool || pg.Pool;
    pool = new Pool({ connectionString: DATABASE_URL });

    // Create table if not exists (single statement for Neon compatibility)
    if (!dbInitialized) {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS app_storage (
          key TEXT PRIMARY KEY,
          value JSONB NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
      `);
      dbInitialized = true;
    }

    return pool;
  } catch (err) {
    console.error('[Storage] PostgreSQL connection failed:', (err as Error).message);
    return null;
  }
}

/**
 * Get a value by key.
 */
export async function storageGet<T = any>(key: string): Promise<T | null> {
  const db = await getPool();

  if (db) {
    try {
      const { rows } = await db.query('SELECT value FROM app_storage WHERE key = $1', [key]);
      return rows[0]?.value || null;
    } catch (err) {
      console.error(`[Storage] GET ${key} failed:`, (err as Error).message);
    }
  }

  // Fallback to file
  try {
    const filePath = join(dataDir(), `${key}.json`);
    if (existsSync(filePath)) {
      return JSON.parse(readFileSync(filePath, 'utf-8'));
    }
  } catch {}

  return null;
}

/**
 * Get a value by key, saying whether the read worked. Use this where a failed read must not
 * be mistaken for "not set" (permission checks).
 */
export async function storageGetChecked<T = any>(key: string): Promise<{ ok: boolean; value: T | null }> {
  if (DATABASE_URL) {
    const db = await getPool();
    if (!db) return { ok: false, value: null };
    try {
      const { rows } = await db.query('SELECT value FROM app_storage WHERE key = $1', [key]);
      return { ok: true, value: rows[0]?.value ?? null };
    } catch (err) {
      console.error(`[Storage] GET ${key} failed:`, (err as Error).message);
      return { ok: false, value: null };
    }
  }

  try {
    const filePath = join(dataDir(), `${key}.json`);
    return { ok: true, value: existsSync(filePath) ? JSON.parse(readFileSync(filePath, 'utf-8')) : null };
  } catch {
    return { ok: false, value: null };
  }
}

/**
 * Set a value by key.
 */
export async function storageSet(key: string, value: any): Promise<void> {
  const db = await getPool();

  if (db) {
    try {
      await db.query(
        `INSERT INTO app_storage (key, value, updated_at) VALUES ($1, $2, NOW())
         ON CONFLICT (key) DO UPDATE SET value = $2, updated_at = NOW()`,
        [key, JSON.stringify(value)]
      );
      return;
    } catch (err) {
      console.error(`[Storage] SET ${key} failed:`, (err as Error).message);
    }
  }

  // Fallback to file
  try {
    if (!existsSync(dataDir())) mkdirSync(dataDir(), { recursive: true });
    writeFileSync(join(dataDir(), `${key}.json`), JSON.stringify(value, null, 2));
  } catch (err) {
    console.error(`[Storage] File write failed:`, (err as Error).message);
  }
}

/** Files in kernova-data that belong to Kernova, not to Aura's storage */
const KERNOVA_FILES = new Set(['agent-budgets', 'tool-store']);

/** Every key in storage, sorted */
export async function storageKeys(): Promise<string[]> {
  const db = await getPool();
  if (db) {
    const { rows } = await db.query('SELECT key FROM app_storage ORDER BY key');
    return rows.map((r: { key: string }) => r.key);
  }
  if (!existsSync(dataDir())) return [];
  const { readdirSync } = await import('fs');
  return readdirSync(dataDir())
    .filter(f => f.endsWith('.json'))
    .map(f => f.slice(0, -5))
    .filter(k => !KERNOVA_FILES.has(k))
    .sort();
}

/**
 * Runs SQL on the database when DATABASE_URL is set; null when there's no database. For the few
 * things that work on Kernova's own tables (starting over)
 */
export async function databaseQuery<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[] | null> {
  const db = await getPool();
  if (!db) return null;
  const { rows } = await db.query(sql, params);
  return rows as T[];
}

/**
 * Delete a value by key.
 */
export async function storageDel(key: string): Promise<void> {
  const db = await getPool();

  if (db) {
    try {
      await db.query('DELETE FROM app_storage WHERE key = $1', [key]);
      return;
    } catch {}
  }

  // Fallback: delete file
  try {
    const { unlinkSync } = await import('fs');
    const filePath = join(dataDir(), `${key}.json`);
    if (existsSync(filePath)) unlinkSync(filePath);
  } catch {}
}
