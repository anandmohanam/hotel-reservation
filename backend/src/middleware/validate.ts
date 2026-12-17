import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { z, ZodType } from 'zod';
import { badRequest } from '../utils/errors';

export interface RequestSchemas {
  params?: ZodType;
  query?: ZodType;
  body?: ZodType;
}

type Output<T> = T extends ZodType ? z.output<T> : undefined;

export interface ValidatedInput<S extends RequestSchemas> {
  params: Output<S['params']>;
  query: Output<S['query']>;
  body: Output<S['body']>;
}

const PARTS = ['params', 'query', 'body'] as const;

/**
 * Wraps a controller so it only ever sees parsed, typed input. Validation failures become a
 * 400 with per-field details; any thrown error is forwarded to the error middleware.
 */
export function validated<S extends RequestSchemas>(
  schemas: S,
  handler: (input: ValidatedInput<S>, req: Request, res: Response) => Promise<void> | void,
): RequestHandler {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      const input: Record<string, unknown> = {};
      for (const part of PARTS) {
        const schema = schemas[part];
        if (!schema) continue;
        const result = schema.safeParse(req[part] ?? {});
        if (!result.success) {
          const details = result.error.issues.map((issue) => ({
            field: [part, ...issue.path.map(String)].join('.'),
            message: issue.message,
          }));
          throw badRequest('VALIDATION_ERROR', details[0]?.message ?? 'Invalid request', details);
        }
        input[part] = result.data;
      }
      await handler(input as unknown as ValidatedInput<S>, req, res);
    } catch (err) {
      next(err);
    }
  };
}
