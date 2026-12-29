export interface ValidationIssue {
  path: string;
  message: string;
  code?: string;
}

export class RVCMSError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly details?: unknown;

  constructor(
    message: string,
    code = 'RVCMS_ERROR',
    statusCode = 500,
    details?: unknown,
  ) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ValidationError extends RVCMSError {
  public readonly issues: ValidationIssue[];

  constructor(issues: ValidationIssue[], message = 'Validation failed') {
    super(message, 'VALIDATION_ERROR', 400, { issues });
    this.issues = issues;
  }
}

export class UnauthorizedError extends RVCMSError {
  constructor(message = 'Authentication required') {
    super(message, 'UNAUTHORIZED', 401);
  }
}

export class ForbiddenError extends RVCMSError {
  constructor(message = 'You do not have permission to perform this action') {
    super(message, 'FORBIDDEN', 403);
  }
}

export class NotFoundError extends RVCMSError {
  constructor(message = 'Resource not found') {
    super(message, 'NOT_FOUND', 404);
  }
}

export class ConflictError extends RVCMSError {
  constructor(message = 'Resource conflict') {
    super(message, 'CONFLICT', 409);
  }
}

export class TooManyRequestsError extends RVCMSError {
  public readonly retryAfterSeconds?: number;

  constructor(
    message = 'Too many requests. Please try again later.',
    retryAfterSeconds?: number,
  ) {
    super(
      message,
      'TOO_MANY_REQUESTS',
      429,
      retryAfterSeconds !== undefined ? { retryAfterSeconds } : undefined,
    );
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export class ConfigError extends RVCMSError {
  constructor(message: string, details?: unknown) {
    super(message, 'CONFIG_ERROR', 500, details);
  }
}
