import { z } from 'zod';

export const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  NEXT_PUBLIC_APP_NAME: z.string().default('Rush Dispatch'),
  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),

  // Database
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  POSTGRES_PRISMA_URL: z.string().optional(),
  POSTGRES_URL_NON_POOLING: z.string().optional(),

  // Auth & Session
  AUTH_SECRET: z.string().default('development-auth-secret-change-in-production-min-32-chars'),
  AUTH_URL: z.string().optional().default('http://localhost:3000'),
  SESSION_SECRET: z.string().optional(),

  // Encryption keys (AES-256-GCM)
  EMAIL_ENCRYPTION_KEY: z.string().optional(),
  TELEMATICS_ENCRYPTION_KEY: z.string().optional(),

  // Background Jobs
  CRON_SECRET: z.string().optional().default('development-cron-secret-2026'),

  // AI Copilot
  AI_PROVIDER: z.enum(['gemini', 'mock', 'openai']).default('gemini'),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().default('gemini-flash-lite-latest'),

  // Storage
  STORAGE_PROVIDER: z.enum(['local', 's3']).default('local'),
  S3_BUCKET_NAME: z.string().optional(),
  S3_REGION: z.string().optional().default('us-east-1'),
  S3_ACCESS_KEY_ID: z.string().optional(),
  S3_SECRET_ACCESS_KEY: z.string().optional(),
  S3_ENDPOINT: z.string().optional(),
  S3_MOCK_STORAGE: z.enum(['true', 'false']).optional().default('false'),

  // Billing
  BILLING_PROVIDER: z.enum(['MOCK', 'STRIPE']).default('MOCK'),
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: z.string().optional(),

  // Email Integration
  EMAIL_PROVIDER: z.enum(['mock', 'gmail', 'outlook']).default('mock'),

  // Telematics & GPS
  TELEMATICS_PROVIDER: z.enum(['mock', 'samsara', 'motive', 'geotab']).default('mock'),

  // Routing
  ROUTING_PROVIDER: z.enum(['here', 'google_maps', 'mapbox', 'manual']).default('manual'),
  ROUTING_API_KEY: z.string().optional(),

  PORT: z.coerce.number().default(3000),
});

export type AppEnvironment = z.infer<typeof environmentSchema>;

export interface EnvironmentValidationResult {
  valid: boolean;
  environment: string;
  databaseProvider: 'sqlite' | 'postgresql';
  storageProvider: 'local' | 's3';
  aiProvider: string;
  billingProvider: string;
  errors: string[];
}

/**
 * Validates the runtime environment against the specification without leaking secrets
 */
export function validateEnvironment(env = process.env): EnvironmentValidationResult {
  const result = environmentSchema.safeParse(env);
  const errors: string[] = [];

  if (!result.success) {
    for (const issue of result.error.issues) {
      const path = issue.path.join('.');
      errors.push(`Config validation error on key '${path}': ${issue.message}`);
    }
  }

  const isProduction = (env.NODE_ENV || '').toLowerCase() === 'production';
  const isStaging = (env.APP_ENV || '').toLowerCase() === 'staging' || env.NEXT_PUBLIC_APP_URL?.includes('staging');

  // Production and Staging strict security checks
  if (isProduction || isStaging) {
    // 1. Auth secret
    const authSecret = env.AUTH_SECRET || env.SESSION_SECRET || '';
    if (!authSecret || authSecret.includes('development-auth-secret') || authSecret.length < 32) {
      errors.push("Production/Staging requires a strong, random AUTH_SECRET of at least 32 characters");
    }

    // 2. Cron secret validation
    const cronSecret = env.CRON_SECRET || env.AUTH_SECRET || '';
    if (!cronSecret || cronSecret.includes('development-cron-secret')) {
      errors.push("Production/Staging requires a dedicated, non-default CRON_SECRET for background job execution");
    }

    // 3. AI provider key
    if ((env.AI_PROVIDER || 'gemini') === 'gemini' && !env.GEMINI_API_KEY) {
      errors.push("AI_PROVIDER='gemini' requires GEMINI_API_KEY to be set in production");
    }

    // 4. Storage provider validation
    if ((env.STORAGE_PROVIDER || '').toLowerCase() === 's3') {
      if (!env.S3_BUCKET_NAME) errors.push("STORAGE_PROVIDER='s3' requires S3_BUCKET_NAME");
      if (!env.S3_ACCESS_KEY_ID) errors.push("STORAGE_PROVIDER='s3' requires S3_ACCESS_KEY_ID");
      if (!env.S3_SECRET_ACCESS_KEY) errors.push("STORAGE_PROVIDER='s3' requires S3_SECRET_ACCESS_KEY");
    }

    // 5. Stripe provider validation
    if ((env.BILLING_PROVIDER || '').toUpperCase() === 'STRIPE') {
      if (!env.STRIPE_SECRET_KEY) errors.push("BILLING_PROVIDER='STRIPE' requires STRIPE_SECRET_KEY");
      if (!env.STRIPE_WEBHOOK_SECRET) errors.push("BILLING_PROVIDER='STRIPE' requires STRIPE_WEBHOOK_SECRET");
    }
  }

  const dbUrl = env.DATABASE_URL || env.POSTGRES_PRISMA_URL || '';
  const databaseProvider: 'sqlite' | 'postgresql' = dbUrl.startsWith('postgresql:') || dbUrl.startsWith('postgres:')
    ? 'postgresql'
    : 'sqlite';

  const storageProvider: 'local' | 's3' = (env.STORAGE_PROVIDER || '').toLowerCase() === 's3'
    ? 's3'
    : 'local';

  return {
    valid: errors.length === 0,
    environment: env.NODE_ENV || 'development',
    databaseProvider,
    storageProvider,
    aiProvider: env.AI_PROVIDER || 'gemini',
    billingProvider: env.BILLING_PROVIDER || 'MOCK',
    errors,
  };
}
