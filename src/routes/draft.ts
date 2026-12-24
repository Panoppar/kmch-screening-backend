import { Router } from 'express';
import { requireLineUser } from '../auth/lineAuth';
import { badRequest } from '../errors';
import { deleteDraft, getDraft, putDraft } from '../db/repo';

export const draftRouter = Router();

draftRouter.get('/me/screening-draft', requireLineUser, async (req, res, next) => {
  try {
    const draft = await getDraft(req.lineUserId!);
    if (!draft) return res.status(204).end();
    res.json(draft);
  } catch (err) {
    next(err);
  }
});

draftRouter.put('/me/screening-draft', requireLineUser, async (req, res, next) => {
  try {
    const body = req.body;
    if (!body || !body.pathway || !body.answers) throw badRequest('pathway and answers are required');
    await putDraft(req.lineUserId!, body);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});

draftRouter.delete('/me/screening-draft', requireLineUser, async (req, res, next) => {
  try {
    await deleteDraft(req.lineUserId!);
    res.status(204).end();
  } catch (err) {
    next(err);
  }
});
