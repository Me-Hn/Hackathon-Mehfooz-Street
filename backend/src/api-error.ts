const errors = {
  INVALID_REQUEST: { statusCode: 400, message: 'The request is invalid.' },
  NOT_FOUND: { statusCode: 404, message: 'The resource was not found.' },
  CONFLICT: { statusCode: 409, message: 'The request conflicts with the current state.' },
  TOO_MANY_REQUESTS: { statusCode: 429, message: 'Too many moderation requests. Try again shortly.' },
  DATA_UNAVAILABLE: { statusCode: 503, message: 'The data service is temporarily unavailable.' },
} as const;

export class ApiError extends Error {
  readonly statusCode;

  constructor(readonly code: keyof typeof errors) {
    super(errors[code].message);
    this.statusCode = errors[code].statusCode;
  }
}
