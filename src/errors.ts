export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const badRequest = (message: string, code = 'invalid_body') => new ApiError(400, code, message);
export const unauthorized = (message = 'Missing, invalid or expired token') => new ApiError(401, 'unauthorized', message);
export const notFound = (message = 'Not found') => new ApiError(404, 'not_found', message);
