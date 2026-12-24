// Every deployment-specific value comes from environment variables (see .env.example).

function required(name: string, fallback?: string): string {
  const v = process.env[name] ?? fallback;
  if (v === undefined) throw new Error(`Missing required environment variable ${name}`);
  return v;
}

export const config = {
  port: Number(process.env.PORT ?? 8080),

  db: {
    host: required('DB_HOST', 'localhost'),
    port: Number(process.env.DB_PORT ?? 3306),
    user: required('DB_USER', 'kmch'),
    password: required('DB_PASSWORD', 'kmch'),
    database: required('DB_NAME', 'kmch_screening'),
  },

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
  corsOrigin: process.env.CORS_ORIGIN ?? '*',

  /** Shared with the frontend's own VITE_SHOW_PRICES: the engine (carePlanDisplay)
   * only fills in a package's price once the hospital has confirmed it. */
  showPrices: process.env.SHOW_PRICES === 'true',
};
