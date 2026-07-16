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

const DATA_DIR = join(process.cwd(), 'kernova-data');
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
    const filePath = join(DATA_DIR, `${key}.json`);
    if (existsSync(filePath)) {
      return JSON.parse(readFileSync(filePath, 'utf-8'));
    }
  } catch {}

  return null;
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
    if (!existsSync(DATA_DIR)) mkdirSync(DATA_DIR, { recursive: true });
    writeFileSync(join(DATA_DIR, `${key}.json`), JSON.stringify(value, null, 2));
  } catch (err) {
    console.error(`[Storage] File write failed:`, (err as Error).message);
  }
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
    const filePath = join(DATA_DIR, `${key}.json`);
    if (existsSync(filePath)) unlinkSync(filePath);
  } catch {}
}
