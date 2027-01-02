// Every deployment-specific value comes from environment variables (see .env.example).

function required(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined) throw new Error(`Missing required environment variable ${name}`);
  return v;
}

const isProduction = process.env.NODE_ENV === 'production';

export const config = {
  isProduction,
  port: Number(process.env.PORT ?? 8080),

  db: {
    host: required('DB_HOST', 'localhost'),
    port: Number(process.env.DB_PORT ?? 3306),
    user: required('DB_USER', 'kmch'),
    // No default password in production (the Docker image sets NODE_ENV=production).
    password: required('DB_PASSWORD', isProduction ? undefined : 'kmch'),
    database: required('DB_NAME', 'kmch_screening'),
  },

  /** Express 'trust proxy': how many reverse proxies (e.g. the HTTPS proxy) sit in front.
   * Rate limiting uses the client IP they report. 0 = connected directly. */
  trustProxy: Number(process.env.TRUST_PROXY ?? 0),

  /** POST /satisfaction is public (QR code, no login): requests allowed per client IP
   * per 10 minutes. Patients on the hospital Wi-Fi may share one public IP, so keep it generous. */
  satisfactionRateLimit: Number(process.env.SATISFACTION_RATE_LIMIT ?? 30),

  /** LINE Login channel id used to verify ID tokens (POST https://api.line.me/oauth2/v2.1/verify). */
  lineChannelId: process.env.LINE_CHANNEL_ID ?? '',
  /**
   * Development/testing only: skip the call to LINE and accept any bearer token,
   * using it directly as the line_user_id. Must be false (the default) in production.
   */
  lineAuthDevBypass: process.env.LINE_AUTH_DEV_BYPASS === 'true',

  /** Where the (separate) booking system's hand-off page lives. */
  bookingSystemUrl: process.env.BOOKING_SYSTEM_URL ?? '',
  /** Shared secret the booking system sends on /internal/* calls (header: X-Internal-Secret). */
  internalApiSecret: process.env.INTERNAL_API_SECRET ?? '',

  /** CORS origin(s) allowed to call this API (the patient app's URL). */
  // One origin, or several separated by commas (e.g. dev: direct and through Caddy).
  corsOrigins: (process.env.CORS_ORIGIN ?? '*').split(',').map((o) => o.trim()).filter(Boolean),

  /** Shared with the frontend's own VITE_SHOW_PRICES: the engine (carePlanDisplay)
   * only fills in a package's price once the hospital has confirmed it. */
  showPrices: process.env.SHOW_PRICES === 'true',
};

const PLACEHOLDER_SECRETS = new Set(['', 'change-me', 'local-test-secret']);

/**
 * Refuses to start a production process (NODE_ENV=production, as in the Docker
 * image) with a development setting. Development stacks set NODE_ENV=development.
 */
export function assertProductionSafe(): void {
  if (!config.isProduction) return;
  const problems: string[] = [];
  if (config.lineAuthDevBypass) problems.push('LINE_AUTH_DEV_BYPASS must be false');
  if (!config.lineChannelId) problems.push('LINE_CHANNEL_ID must be set');
  if (PLACEHOLDER_SECRETS.has(config.internalApiSecret)) problems.push('INTERNAL_API_SECRET must be a real secret');
  if (config.corsOrigins.length === 0 || config.corsOrigins.includes('*')) problems.push('CORS_ORIGIN must be the patient app origin, not *');
  if (!config.bookingSystemUrl) problems.push('BOOKING_SYSTEM_URL must be set');
  if (problems.length) {
    throw new Error(`Refusing to start in production: ${problems.join('; ')}. (Development stacks set NODE_ENV=development.)`);
  }
}
