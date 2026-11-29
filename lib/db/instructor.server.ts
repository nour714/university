import 'server-only';
import postgres from 'postgres';
import { getEnv } from '@/lib/env';

const globalForDb = globalThis as unknown as {
  instructorSql?: postgres.Sql;
};

function resolveInstructorDbUrl(): string {
  const env = getEnv();
  if (env.INSTRUCTOR_DATABASE_URL && env.INSTRUCTOR_DATABASE_URL.trim().length > 0) {
    return env.INSTRUCTOR_DATABASE_URL;
  }

  // Graceful fallback ONLY in local/embedded-postgres dev & test environments
  const isLocalOrTest =
    process.env.NODE_ENV !== 'production' ||
    process.env.E2E_HTTP_ONLY === '1' ||
    /localhost|127\.0\.0\.1/.test(env.DATABASE_URL_APP);

  if (!isLocalOrTest) {
    throw new Error('[FATAL] INSTRUCTOR_DATABASE_URL is required in production.');
  }

  return env.DATABASE_URL_APP;
}

/**
 * Dedicated connection pool for the Instructor Portal (`/doctor`).
 * Connects with the `academic_instructor` least-privilege PostgreSQL role.
 */
export function getInstructorSql(): postgres.Sql {
  if (!globalForDb.instructorSql) {
    const env = getEnv();
    const dbUrl = resolveInstructorDbUrl();
    globalForDb.instructorSql = postgres(dbUrl, {
      prepare: false, // Required for Supavisor transaction mode
      fetch_types: false, // Prevents pg_catalog type introspection query on connection init
      max: env.DB_POOL_MAX,
      idle_timeout: 15,
      connect_timeout: 8,
      connection: {
        statement_timeout: 8000,
      },
      max_lifetime: 60 * 5,
      ssl: env.DB_SSL === 'require' ? 'require' : false,
    });
  }
  return globalForDb.instructorSql;
}

export const instructorSql = new Proxy(function () {} as unknown as postgres.Sql, {
  apply(_target, _thisArg, argArray) {
    const client = getInstructorSql();
    return Reflect.apply(client as unknown as (...args: unknown[]) => unknown, client, argArray);
  },
  get(_target, prop) {
    const client = getInstructorSql();
    const value = Reflect.get(client, prop);
    if (typeof value === 'function') {
      return value.bind(client);
    }
    return value;
  },
});
