import type { ErrorRequestHandler, RequestHandler } from 'express';
import type { FieldErrors } from '../policies/rules.js';

type AppErrorKind = 'validation' | 'notFound' | 'conflict';

const PROBLEMS = {
  validation: { status: 400, title: 'Validation failed', type: 'https://example.com/errors/validation' },
  notFound: { status: 404, title: 'Not Found', type: 'https://example.com/errors/not-found' },
  conflict: { status: 409, title: 'Conflict', type: 'https://example.com/errors/conflict' },
  internal: {
    status: 500,
    title: 'Internal Server Error',
    type: 'https://example.com/errors/internal-server-error',
  },
} as const satisfies Record<AppErrorKind | 'internal', { status: number; title: string; type: string }>;

export class AppError extends Error {
  constructor(
    readonly kind: AppErrorKind,
    readonly detail: string,
    readonly errors: FieldErrors | null = null,
  ) {
    super(detail);
    this.name = 'AppError';
  }
}

export function validationError(errors: FieldErrors): AppError {
  return new AppError('validation', 'One or more validation errors occurred.', errors);
}

export function notFound(detail: string): AppError {
  return new AppError('notFound', detail);
}

export function conflict(detail: string, errors?: FieldErrors): AppError {
  return new AppError('conflict', detail, errors);
}

export function throwIfAny(errors: FieldErrors): void {
  if (Object.keys(errors).length > 0) throw validationError(errors);
}

function isMalformedJson(err: unknown): boolean {
  return err instanceof SyntaxError && 'type' in err && err.type === 'entity.parse.failed';
}

export const unmatchedRoute: RequestHandler = () => {
  throw notFound('Route not found.');
};

export const problemHandler: ErrorRequestHandler = (err: unknown, req, res, next) => {
  if (res.headersSent) {
    next(err);
    return;
  }
  const appError =
    err instanceof AppError
      ? err
      : isMalformedJson(err)
        ? validationError({ body: ['Request body must be valid JSON.'] })
        : null;
  if (appError === null) req.log.error({ err }, 'Unhandled error');
  const { status, title, type } = PROBLEMS[appError?.kind ?? 'internal'];
  res
    .status(status)
    .type('application/problem+json')
    .json({
      type,
      title,
      status,
      detail: appError?.detail ?? 'An unexpected error occurred.',
      instance: req.originalUrl.split('?')[0],
      traceId: typeof req.id === 'string' ? req.id : null,
      errors: appError?.errors ?? null,
    });
};
