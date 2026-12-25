import { PrismaClient } from "@prisma/client";

/**
 * Resolves the appropriate database URL based on the runtime context.
 * Prioritizes explicit file: URLs for SQLite local development,
 * and postgresql: URLs when running in PostgreSQL staging/production/testing.
 */
function resolveDatabaseUrl(): string | undefined {
  const dbUrl = process.env.DATABASE_URL;
  const pgUrl = process.env.POSTGRES_PRISMA_URL;
  const isPostgresProvider =
    process.env.TEST_POSTGRES === "true" ||
    process.env.DATABASE_PROVIDER?.toLowerCase() === "postgresql";

  // 1. If explicit PostgreSQL provider is configured:
  if (isPostgresProvider) {
    if (pgUrl && (pgUrl.startsWith("postgresql:") || pgUrl.startsWith("postgres:"))) return pgUrl;
    if (dbUrl && (dbUrl.startsWith("postgresql:") || dbUrl.startsWith("postgres:"))) return dbUrl;

    // Safety guard: Strictly block accidental connection to SQLite in PostgreSQL mode
    if (dbUrl && dbUrl.startsWith("file:")) {
      throw new Error(
        "Critical Configuration Error: DATABASE_PROVIDER is set to POSTGRESQL, but DATABASE_URL points to a local SQLite file. Halting startup to prevent data corruption."
      );
    }
  }

  // 2. In production without explicit provider, prioritize PostgreSQL URL if present
  if (process.env.NODE_ENV === "production") {
    if (pgUrl && (pgUrl.startsWith("postgresql:") || pgUrl.startsWith("postgres:"))) return pgUrl;
    if (dbUrl && (dbUrl.startsWith("postgresql:") || dbUrl.startsWith("postgres:"))) return dbUrl;
    if (process.env.STRICT_STAGING_CONFIG === "true" && dbUrl?.startsWith("file:")) {
      throw new Error("Critical Configuration Error: SQLite database cannot be used in production/staging environments.");
    }
  }

  // 3. Normal local development: if DATABASE_URL is PostgreSQL, use it
  if (dbUrl && (dbUrl.startsWith("postgresql:") || dbUrl.startsWith("postgres:"))) {
    return dbUrl;
  }

  // 4. Default to SQLite file URL for local development and unit tests
  if (dbUrl && dbUrl.startsWith("file:")) {
    return dbUrl;
  }

  // 5. Fallback to POSTGRES_PRISMA_URL
  if (pgUrl && (pgUrl.startsWith("postgresql:") || pgUrl.startsWith("postgres:"))) {
    return pgUrl;
  }

  return dbUrl;
}

const activeDatabaseUrl = resolveDatabaseUrl();

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    datasources: activeDatabaseUrl ? { db: { url: activeDatabaseUrl } } : undefined,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") globalForPrisma.prisma = prisma;
