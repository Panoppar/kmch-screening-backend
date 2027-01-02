import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { config } from '../config';
import { badRequest } from '../errors';
import { createSatisfactionResponse } from '../db/satisfactionRepo';

export const satisfactionRouter = Router();

// Public endpoint, so cap it per client IP. Every request counts, valid or not.
const satisfactionLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: config.satisfactionRateLimit,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, res) => {
    res.status(429).json({ error: { code: 'rate_limited', message: 'Too many survey submissions, please try again later' } });
  },
});

// Public: reached by a QR code posted in the hospital, not the LINE app. No auth,
// no patient identity recorded - intentionally anonymous.
satisfactionRouter.post('/satisfaction', satisfactionLimiter, async (req, res, next) => {
  try {
    const body = req.body as { overallScore?: number; willReturn?: boolean; willRecommend?: boolean };
    if (!Number.isInteger(body.overallScore) || body.overallScore! < 1 || body.overallScore! > 5) {
      throw badRequest('overall_score must be an integer from 1 to 5');
    }
    if (typeof body.willReturn !== 'boolean') throw badRequest('will_return must be a boolean');
    if (typeof body.willRecommend !== 'boolean') throw badRequest('will_recommend must be a boolean');

    await createSatisfactionResponse({
      overallScore: body.overallScore!,
      willReturn: body.willReturn,
      willRecommend: body.willRecommend,
    });
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});
