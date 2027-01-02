import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import cors from 'cors';
import { assertProductionSafe, config } from './config';
import { engineConfig, toCamel, toSnake } from 'kmch-screening-engine';
import { ApiError } from './errors';
import { screeningsRouter } from './routes/screenings';
import { draftRouter } from './routes/draft';
import { bookingRouter, internalBookingRouter } from './routes/booking';
import { satisfactionRouter } from './routes/satisfaction';

assertProductionSafe();
engineConfig.showPrices = config.showPrices;

const app = express();
app.set('trust proxy', config.trustProxy);

app.use(cors({ origin: config.corsOrigins.length === 1 ? config.corsOrigins[0] : config.corsOrigins }));
app.use(express.json({ limit: '2mb' }));

// Wire contract: every request/response body is snake_case (docs/api/openapi.yaml);
// route handlers work in camelCase, like the frontend and the engine do.
app.use((req, _res, next) => {
  if (req.body && typeof req.body === 'object') req.body = toCamel(req.body);
  next();
});
app.use((_req, res, next) => {
  const originalJson = res.json.bind(res);
  res.json = (body: unknown) => originalJson(toSnake(body));
  next();
});

app.get('/healthz', (_req, res) => res.json({ ok: true }));

app.use(screeningsRouter);
app.use(draftRouter);
app.use(bookingRouter);
app.use(internalBookingRouter);
app.use(satisfactionRouter);

app.use((req, res) => {
  res.status(404).json({ error: { code: 'not_found', message: `No route for ${req.method} ${req.path}` } });
});

// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof ApiError) {
    return res.status(err.status).json({ error: { code: err.code, message: err.message } });
  }
  console.error(err);
  res.status(500).json({ error: { code: 'internal_error', message: 'Something went wrong' } });
});

app.listen(config.port, () => {
  console.log(`KMCH Screening API listening on :${config.port}`);
});
