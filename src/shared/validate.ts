import type { z } from 'zod';
import { badRequest } from './errors.js';

/** Parses request data with zod; failures become 400 VALIDATION AppErrors. */
export function parse<T>(schema: z.ZodType<T>, data: unknown): T {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw badRequest(
      'VALIDATION',
      'invalid request payload',
      result.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    );
  }
  return result.data;
}
