import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { pool } from '../db';
import { toSqlDateTime } from './sqlDate';

export interface BookingHandoff {
  handoffId: string;
  screeningId: string;
  lineUserId: string;
  packageCode: string;
  recommendedCodes: string[];
  priceThb: number | null;
  status: 'pending' | 'opened' | 'booked' | 'cancelled' | 'expired';
  createdAt: string;
  expiresAt: string;
}

const HANDOFF_TTL_MS = 15 * 60 * 1000;

export function generateToken(): { token: string; tokenHash: string } {
  const token = crypto.randomBytes(32).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  return { token, tokenHash };
}

export async function createBookingHandoff(input: {
  screeningId: string;
  lineUserId: string;
  packageCode: string;
  recommendedCodes: string[];
  priceThb: number | null;
}): Promise<{ handoffId: string; token: string; expiresAt: string }> {
  const handoffId = uuidv4();
  const { token, tokenHash } = generateToken();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + HANDOFF_TTL_MS);

  await pool.execute(
    `INSERT INTO booking_handoffs
       (handoff_id, token_hash, screening_id, line_user_id, package_code, recommended_codes, price_thb, status, created_at, expires_at)
     VALUES (?,?,?,?,?,?,?, 'pending', ?, ?)`,
    [
      handoffId,
      tokenHash,
      input.screeningId,
      input.lineUserId,
      input.packageCode,
      JSON.stringify(input.recommendedCodes),
      input.priceThb,
      toSqlDateTime(now.toISOString()),
      toSqlDateTime(expiresAt.toISOString()),
    ],
  );

  return { handoffId, token, expiresAt: expiresAt.toISOString() };
}

/** Reads the hand-off by its one-time token and marks it opened. Returns null if unknown, expired or already opened. */
export async function consumeBookingHandoff(token: string): Promise<BookingHandoff | null> {
  const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
  const [rows] = await pool.query<any[]>(`SELECT * FROM booking_handoffs WHERE token_hash = ?`, [tokenHash]);
  const row = (rows as any[])[0];
  if (!row) return null;
  if (row.status !== 'pending' || new Date(row.expires_at).getTime() < Date.now()) return null;

  await pool.execute(`UPDATE booking_handoffs SET status = 'opened', opened_at = ? WHERE handoff_id = ?`, [
    toSqlDateTime(new Date().toISOString()),
    row.handoff_id,
  ]);

  return {
    handoffId: row.handoff_id,
    screeningId: row.screening_id,
    lineUserId: row.line_user_id,
    packageCode: row.package_code,
    recommendedCodes: typeof row.recommended_codes === 'string' ? JSON.parse(row.recommended_codes) : row.recommended_codes,
    priceThb: row.price_thb === null ? null : Number(row.price_thb),
    status: 'opened',
    createdAt: new Date(row.created_at).toISOString(),
    expiresAt: new Date(row.expires_at).toISOString(),
  };
}

export async function setBookingHandoffStatus(
  handoffId: string,
  status: 'booked' | 'cancelled',
  appointmentAt: string | null,
  bookingRef: string | null,
): Promise<boolean> {
  const [result] = await pool.execute<any>(
    `UPDATE booking_handoffs SET status = ?, appointment_at = ?, booking_ref = ? WHERE handoff_id = ?`,
    [status, appointmentAt ? toSqlDateTime(appointmentAt) : null, bookingRef, handoffId],
  );
  return (result as any).affectedRows > 0;
}
