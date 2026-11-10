import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { tanstackStartCookies } from 'better-auth/tanstack-start'
import { getDb } from '#/db'
import * as schema from '#/db/schema'
import { getBindings } from '#/lib/bindings'

let cachedAuth: Awaited<ReturnType<typeof createAuth>> | null = null

async function createAuth() {
  const [db, bindings] = await Promise.all([getDb(), getBindings()])

  return betterAuth({
    database: drizzleAdapter(db, {
      provider: 'pg',
      schema: schema,
    }),
    session: {
      cookieCache: {
        enabled: true,
        maxAge: 30,
      },
    },
    secret: bindings.BETTER_AUTH_SECRET,
    baseURL: {
      // Hosts are matched against the raw `host` header, which INCLUDES the
      // port — a bare "localhost" never matches "localhost:3000", and the
      // mismatch silently falls through to `fallback` (i.e. production).
      allowedHosts: [
        'sioralabs.com',
        'www.sioralabs.com',
        'siora-ai.glitchxabhay.workers.dev',
        'localhost:3000',
        '127.0.0.1:3000',
      ],
      fallback: 'https://sioralabs.com',
    },
    // Required because baseURL is a dynamic config: better-auth can no longer
    // derive a single default origin from it, so the CSRF origin check needs
    // the full list (scheme + port) of every origin we serve.
    // A host missing here is rejected as INVALID_CALLBACK_URL on sign-in even
    // though the base URL resolves — the two lists are separate mechanisms.
    trustedOrigins: [
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'https://sioralabs.com',
      'https://www.sioralabs.com',
      'https://siora-ai.glitchxabhay.workers.dev',
    ],
    trustedProxyHeaders: true,
    socialProviders: {
      google: {
        clientId: bindings.GOOGLE_CLIENT_ID ?? '',
        clientSecret: bindings.GOOGLE_CLIENT_SECRET ?? '',
      },
      github: {
        clientId: bindings.GITHUB_CLIENT_ID ?? '',
        clientSecret: bindings.GITHUB_CLIENT_SECRET ?? '',
      },
    },
    account: {
      accountLinking: {
        enabled: true,
        allowDifferentEmails: false,
      },
    },
    plugins: [tanstackStartCookies()],
  })
}

export async function getAuth() {
  if (!cachedAuth) cachedAuth = await createAuth()
  return cachedAuth
}

/** Session lookup for API route handlers. Reads the request we have in scope
 *  instead of the SSR request context (which Start does not populate inside a
 *  server route handler). */
export async function getSession(headers: Headers) {
  const auth = await getAuth()
  return auth.api.getSession({ headers })
}
