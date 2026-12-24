import mysql from 'mysql2/promise';
import { config } from './config';

export const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  charset: 'utf8mb4_unicode_ci',
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: false,
  // mysql 8's caching_sha2_password keeps a fast-auth cache in memory on the
  // server; it is empty after any mysqld restart (crash, OOM, maintenance),
  // and the next new connection then needs the server's RSA key to send the
  // password safely without TLS. Without this, that handshake is refused and
  // every connection the pool tries to open after a MySQL restart fails with
  // PUBLIC_KEY_RETRIEVAL_NOT_ALLOWED, permanently, until the backend itself
  // restarts. Safe on this trusted docker-internal network; a deployment
  // reachable over a real network should use TLS (`ssl: {}`) instead.
  allowPublicKeyRetrieval: true,
});

export async function withTransaction<T>(fn: (conn: mysql.PoolConnection) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
