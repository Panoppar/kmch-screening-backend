import type { NextFunction, Request, Response } from 'express';
import { config } from '../config';
import { unauthorized } from '../errors';

/** Guards /internal/* (the booking system). Shared-secret header; put it behind the
 * internal network as well, this header alone is not meant to be the only control. */
export function requireInternalSecret(req: Request, _res: Response, next: NextFunction) {
  if (!config.internalApiSecret) return next(unauthorized('INTERNAL_API_SECRET is not configured on the server'));
  if (req.header('x-internal-secret') !== config.internalApiSecret) return next(unauthorized());
  next();
}
