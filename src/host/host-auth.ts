/**
 * Owner-only admission for the doctor's HTTP routes.
 *
 * The Host web server has no server-wide authentication policy: each route
 * owner enforces its own. This module is that policy for the doctor, and it is
 * intentionally strict — the doctor reads plugin inventories, profile paths and
 * credential *metadata*, so a route reachable by anything other than the local
 * signed-in owner would be a disclosure bug rather than a convenience.
 *
 * Admission gates, in order:
 *
 * 1. **Host policy.** `requestRejection` applies the configured Host/Origin and
 *    authentication fence before any local checks or owner lookup.
 * 2. **Origin.** When the browser sends an `Origin`, it must be loopback: this
 *    blocks a page on the open internet from driving the local doctor through
 *    the user's browser.
 * 3. **Host.** The `Host` header must name a loopback authority, so a rebound
 *    DNS name cannot reach the port.
 * 4. **Principal.** The connection service must admit the request as the
 *    `owner` principal. An unauthenticated or foreign caller gets 401/403.
 *
 * Every response, including errors, is `no-store`: a cached diagnosis would
 * outlive the credential it described.
 *
 * @module dsh-provider-doctor/host/host-auth
 */

import type { IncomingMessage, ServerResponse } from 'node:http'
import { hostIsLoopback, originIsLoopback } from './loopback.ts'

/** The narrowly-typed slice of the `connection` service used here. */
export interface ConnectionLike {
  requestRejection?(request: IncomingMessage): unknown
  isTrustedRequest?(request: IncomingMessage): unknown
  admit?(request: IncomingMessage):
    | { peer: { principal: { kind: string } } }
    | { rejection: 401 | 403 | 503 }
}

/** The narrowly-typed slice of DSH 0.3.0+ `connection.authentication` used here. */
export interface AuthenticationLike {
  authenticate?(request: IncomingMessage):
    | { peer: { principal: { kind: string } } }
    | { rejection: 401 | 403 | 503 }
}

/** The slice of the Host context this module reads. */
export interface AuthContext {
  get(service: 'connection'): ConnectionLike | undefined
}

/** A JSON response writer that never leaks a body on a rejected request. */
function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(payload),
    'Cache-Control': 'no-store',
  })
  res.end(payload)
}

/**
 * Why a request was refused, or `undefined` when it should proceed.
 *
 * Exported so a test can assert each gate without standing up a server.
 *
 * @param req - The incoming request.
 * @param connection - The connection service, when the host provides one.
 * @returns The status to refuse with, or `undefined` to proceed.
 */
export function refusalFor(
  req: IncomingMessage,
  connection: ConnectionLike | undefined,
  authentication?: AuthenticationLike | undefined,
): 401 | 403 | undefined {
  try {
    if (connection == null || typeof connection.admit !== 'function') return 401
    let useDsh03Auth = false
    if (connection.requestRejection !== undefined) {
      if (typeof connection.requestRejection !== 'function') return 401
      const rejection = connection.requestRejection(req)
      if (rejection !== undefined) {
        void Promise.resolve(rejection).catch(() => {})
        return rejection === 401 ? 401 : 403
      }
    } else if (typeof connection.isTrustedRequest === 'function') {
      const trusted = connection.isTrustedRequest(req)
      if (trusted !== true) {
        void Promise.resolve(trusted).catch(() => {})
        return 403
      }
      useDsh03Auth = true
    } else {
      return 401
    }
    if (!hostIsLoopback(req.headers.host)) return 403
    if (!originIsLoopback(req.headers.origin)) return 403
    let admission: ReturnType<NonNullable<ConnectionLike['admit']>>
    try {
      admission = connection.admit(req)
    } catch (error) {
      if (
        useDsh03Auth
        && error instanceof Error
        && (error.message.includes('connection:authentication') || error.message.includes('connection.authentication'))
        && error.message.includes('without inject')
        && typeof authentication?.authenticate === 'function'
      ) {
        admission = authentication.authenticate(req)
      } else {
        throw error
      }
    }
    void Promise.resolve(admission).catch(() => {})
    if (admission == null || typeof admission !== 'object' || 'then' in admission) return 403
    if ('rejection' in admission) return admission.rejection === 401 ? 401 : 403
    return admission.peer?.principal?.kind === 'owner' ? undefined : 403
  } catch {
    return 403
  }
}

/**
 * Wrap a handler with the doctor's admission policy.
 *
 * The handler is only called once every gate passed, so it may assume an
 * owner-authenticated loopback request. Verb checking is the caller's job: the
 * doctor has one read-only `GET` family and one explicit `POST` family, and a
 * shared gate here would have to know which route is which.
 *
 * @param ctx - The Host context (read for the `connection` service).
 * @param handler - The real route body.
 * @returns A Node request handler.
 */
export function withOwnerAuth(
  ctx: AuthContext,
  handler: (req: IncomingMessage, res: ServerResponse) => void | Promise<void>,
): (req: IncomingMessage, res: ServerResponse) => Promise<void> {
  return async (req, res) => {
    let refusal: 401 | 403 | undefined
    try {
      const connection = ctx.get('connection')
      let authentication: AuthenticationLike | undefined
      if (connection != null && connection.requestRejection === undefined) {
        const getService = ctx.get as (service: string) => unknown
        try {
          authentication = getService('connection:authentication') as AuthenticationLike | undefined
        } catch {}
        if (authentication === undefined) {
          try {
            authentication = getService('connection.authentication') as AuthenticationLike | undefined
          } catch {}
        }
      }
      refusal = refusalFor(req, connection, authentication)
    } catch { refusal = 403 }
    if (refusal !== undefined) {
      res.setHeader('Cache-Control', 'no-store')
      sendJson(res, refusal, { error: refusal === 401 ? 'unauthorized' : 'forbidden' })
      return
    }
    res.setHeader('Cache-Control', 'no-store')
    try {
      await handler(req, res)
    } catch (error) {
      if (res.headersSent) {
        res.end()
        return
      }
      sendJson(res, 500, { error: 'internal-error', message: messageOf(error) })
    }
  }
}

/** A short, redaction-safe description of a thrown value. */
function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message === '' ? error.name : error.message
  return 'unknown error'
}
