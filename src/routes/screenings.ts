import { Router } from 'express';
import { requireLineUser } from '../auth/lineAuth';
import { badRequest, notFound } from '../errors';
import { scoreScreening } from 'kmch-screening-engine';
import { getScreeningForUser, insertScreening, listScreeningsForUser, SCREENING_LIST_DEFAULT_LIMIT } from '../db/repo';
import type { Pathway, ScreeningFormData, TargetedModule } from 'kmch-screening-engine';

export const screeningsRouter = Router();

interface SubmitScreeningRequest {
  formVersion?: string;
  pathway?: Pathway;
  targetedModule?: TargetedModule | null;
  personType?: ScreeningFormData['personType'];
  arrivalRoute?: 'self' | 'employer' | null;
  employerName?: string | null;
  answers?: ScreeningFormData;
}

screeningsRouter.post('/screenings', requireLineUser, async (req, res, next) => {
  try {
    const body = req.body as SubmitScreeningRequest;
    if (!body.pathway || !body.answers || !body.formVersion) {
      throw badRequest('form_version, pathway and answers are required');
    }
    if (body.arrivalRoute === 'employer' && !body.employerName) {
      throw badRequest('employer_name is required when arrival_route is employer');
    }

    const scored = scoreScreening({
      pathway: body.pathway,
      targetedModule: body.targetedModule ?? null,
      answers: body.answers,
    });

    const now = new Date().toISOString();
    const record = await insertScreening(
      {
        formVersion: body.formVersion,
        pathway: body.pathway,
        targetedModule: body.targetedModule ?? null,
        personType: body.personType ?? null,
        arrivalRoute: body.arrivalRoute ?? null,
        employerName: body.employerName ?? null,
        answers: body.answers,
        lineUserId: req.lineUserId!,
        consentGivenAt: now,
      },
      scored,
      now,
    );

    res.status(201).json(record);
  } catch (err) {
    next(err);
  }
});

screeningsRouter.get('/me/screenings', requireLineUser, async (req, res, next) => {
  try {
    const limit = req.query.limit !== undefined ? Number(req.query.limit) : SCREENING_LIST_DEFAULT_LIMIT;
    const offset = req.query.offset !== undefined ? Number(req.query.offset) : 0;
    if (!Number.isFinite(limit) || !Number.isFinite(offset)) {
      throw badRequest('limit and offset must be numbers');
    }
    const items = await listScreeningsForUser(req.lineUserId!, { limit, offset });
    res.json({ items });
  } catch (err) {
    next(err);
  }
});

screeningsRouter.get('/me/screenings/:screeningId', requireLineUser, async (req, res, next) => {
  try {
    const record = await getScreeningForUser(req.params.screeningId, req.lineUserId!);
    if (!record) throw notFound('Screening not found');
    res.json(record);
  } catch (err) {
    next(err);
  }
});
