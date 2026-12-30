import { Router } from 'express';
import { badRequest } from '../errors';
import { createSatisfactionResponse } from '../db/satisfactionRepo';

export const satisfactionRouter = Router();

// Public: reached by a QR code posted in the hospital, not the LINE app. No auth,
// no patient identity recorded - intentionally anonymous.
satisfactionRouter.post('/satisfaction', async (req, res, next) => {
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
