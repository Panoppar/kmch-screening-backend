import { Router } from 'express';
import { requireLineUser } from '../auth/lineAuth';
import { requireInternalSecret } from '../auth/internalAuth';
import { ApiError, badRequest, notFound } from '../errors';
import { config } from '../config';
import { BOOKABLE_PACKAGE_IDS } from 'kmch-screening-engine';
import { getScreeningByIdAnyUser } from '../db/repo';
import { consumeBookingHandoff, createBookingHandoff, setBookingHandoffStatus } from '../db/bookingRepo';

export const bookingRouter = Router();
export const internalBookingRouter = Router();

bookingRouter.post('/booking-handoffs', requireLineUser, async (req, res, next) => {
  try {
    const body = req.body as {
      screeningId?: string;
      packageCode?: string;
      recommendedCodes?: string[];
      priceThb?: number | null;
    };
    if (!body.screeningId || !body.packageCode) throw badRequest('screening_id and package_code are required');
    if (!(BOOKABLE_PACKAGE_IDS as readonly string[]).includes(body.packageCode)) {
      throw new ApiError(422, 'package_not_bookable', 'This package cannot be booked online');
    }
    const owner = await getScreeningByIdAnyUser(body.screeningId);
    if (!owner || owner.lineUserId !== req.lineUserId) throw notFound('Screening not found');

    const { handoffId, token, expiresAt } = await createBookingHandoff({
      screeningId: body.screeningId,
      lineUserId: req.lineUserId!,
      packageCode: body.packageCode,
      recommendedCodes: body.recommendedCodes ?? [],
      priceThb: body.priceThb ?? null,
    });

    res.status(201).json({
      handoffId,
      redirectUrl: `${config.bookingSystemUrl}?handoff=${encodeURIComponent(token)}`,
      expiresAt,
    });
  } catch (err) {
    next(err);
  }
});

// ---- internal: the (separate) booking system ----

internalBookingRouter.get('/internal/booking-handoffs/:token', requireInternalSecret, async (req, res, next) => {
  try {
    const handoff = await consumeBookingHandoff(req.params.token);
    if (!handoff) return res.status(410).json({ error: { code: 'gone', message: 'Token expired or already used' } });
    res.json(handoff);
  } catch (err) {
    next(err);
  }
});

internalBookingRouter.post('/internal/booking-handoffs/:handoffId/status', requireInternalSecret, async (req, res, next) => {
  try {
    const body = req.body as { status?: 'booked' | 'cancelled'; appointmentAt?: string | null; bookingRef?: string | null };
    if (body.status !== 'booked' && body.status !== 'cancelled') throw badRequest('status must be booked or cancelled');
    await setBookingHandoffStatus(req.params.handoffId, body.status, body.appointmentAt ?? null, body.bookingRef ?? null);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});
