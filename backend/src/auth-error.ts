const errors = {
  UNAUTHORIZED: { statusCode: 401, message: 'A valid access token is required.' },
  FORBIDDEN: { statusCode: 403, message: 'You do not have access to this resource.' },
  AUTH_UNAVAILABLE: { statusCode: 503, message: 'Authentication is temporarily unavailable.' },
} as const;

export class AuthError extends Error {
  readonly statusCode;
  readonly headers;

  constructor(readonly code: keyof typeof errors) {
    super(errors[code].message);
    this.statusCode = errors[code].statusCode;
    this.headers = code === 'UNAUTHORIZED' ? { 'www-authenticate': 'Bearer' } : undefined;
  }
}
