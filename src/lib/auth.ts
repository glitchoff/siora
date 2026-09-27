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
      allowedHosts: [
        'siora-ai.glitchxabhay.workers.dev',
        'localhost',
        '127.0.0.1',
      ],
      fallback: 'https://siora-ai.glitchxabhay.workers.dev',
    },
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
