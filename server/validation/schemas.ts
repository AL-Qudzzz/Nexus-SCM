import { z } from 'zod';
import { AppError } from '../services/helpers.ts';

export function parseOrThrow<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) {
    const first = result.error.issues[0];
    const field = first?.path?.join('.') || 'payload';
    throw new AppError(400, 'VALIDATION_ERROR', `${field}: ${first?.message || 'Invalid input.'}`, result.error.issues);
  }
  return result.data;
}

export const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required.'),
  password: z.string().min(1, 'Password is required.'),
});

export const updateProfileSchema = z.object({
  displayName: z.string().trim().min(2, 'Display name must be at least 2 characters.').max(120),
});

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Current password is required.'),
  newPassword: z.string().min(10, 'New password must be at least 10 characters.').max(128),
});

export const forecastRunSchema = z.object({
  metricGroup: z.enum(['SALES', 'PRODUCTION', 'EXPORTS', 'LEXUS_SALES', 'ELECTRIFIED_SALES']).default('SALES'),
  regionCode: z.string().trim().min(1).default('GLOBAL'),
  horizon: z.coerce.number().int().min(1).max(24).default(6),
  method: z.enum(['SEASONAL_NAIVE', 'MOVING_AVERAGE']).default('SEASONAL_NAIVE'),
  windowSize: z.coerce.number().int().min(2).max(12).optional(),
  runSync: z.boolean().optional(),
});

export const dealerSwapCreateSchema = z.object({
  sourceDealerId: z.string().trim().min(1),
  targetDealerId: z.string().trim().min(1),
  modelId: z.string().trim().min(1),
  requestedQty: z.coerce.number().positive(),
  reason: z.string().trim().min(3, 'Reason is required.'),
  submitImmediately: z.boolean().optional(),
});

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
  q: z.string().trim().optional(),
  sort: z.string().trim().optional(),
  order: z.enum(['asc', 'desc']).default('desc'),
  mine: z.boolean().optional(),
});
