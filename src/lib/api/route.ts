import { z } from 'zod';
import { serverEnv } from '@/config/env';
import { db, withTx, type Tx } from '@/db/client';
import { newId } from '@/lib/ids';
import { isTrustedOrigin } from '@/modules/auth/lib/origin';
import { can as userCan, type SessionUser } from '@/modules/auth/lib/types';
import { userFromRequest } from '@/modules/auth/server/request-user';
import { AppError, describeError, mapError, type ErrorBody } from './errors';
import { beginMutation, isMutationId, isStorable, MUTATION_HEADER, releaseMutation, requestHash, storeResponse } from './idempotency';
import { logRequest } from './log';
import { recordError } from '@/modules/system/server/log';
import { exemptFromMaintenance, maintenanceOn } from './maintenance';
import { clientIp, rateLimit } from './rate-limit';

export interface Actor {
  userId: string | null;
  label: string;
  can: (permission: string) => boolean;
}

type Schema = z.ZodType;
type Out<S extends Schema | undefined> = S extends Schema ? z.output<S> : undefined;

export interface RouteContext<B, Q, P, U> {
  request: Request;
  user: U;
  actor: Actor;
  body: B;
  query: Q;
  params: P;
  /** The request's transaction with `withTx: true`; otherwise the shared connection (every statement commits alone). */
  tx: Tx;
  now: Date;
  ip: string;
  requestId: string;
  /** From the X-Client-Mutation-Id header, when present. */
  mutationId: string | null;
}

export interface RouteOptions<B extends Schema | undefined, Q extends Schema | undefined, P extends Schema | undefined, A extends 'required' | 'public'> {
  /** `required` (default) needs a signed-in user; `public` runs without one (sign-in, health). */
  auth?: A;
  /** The user needs this permission. */
  permission?: string;
  /** The user needs at least one of these permissions. */
  anyOf?: readonly string[];
  body?: B;
  query?: Q;
  params?: P;
  /** Run the handler in one transaction that also stores the idempotent answer. */
  withTx?: boolean;
  /** Replay answers for a repeated X-Client-Mutation-Id (default true for POST, PUT, PATCH, DELETE). */
  idempotent?: boolean;
  rateLimit?: { limit: number; windowSeconds: number; per?: 'user' | 'ip'; name?: string };
  /** Skip JSON parsing so the handler reads `ctx.request` itself (uploads). Size and idempotency still apply. */
  raw?: boolean;
  maxBodyBytes?: number;
  /** HTTP status for a successful JSON answer (default 200). */
  successStatus?: number;
  /** For machine-to-machine routes that authenticate with their own token instead of the cookie. */
  skipOriginCheck?: boolean;
  /** Let a user who must change their password call this route (change-password, sign-out, session). */
  allowPasswordChange?: boolean;
}

type UserOf<A> = A extends 'public' ? SessionUser | null : SessionUser;
export type RouteHandler<B, Q, P, U> = (ctx: RouteContext<B, Q, P, U>) => Promise<unknown>;
type NextContext = { params?: Promise<Record<string, string | string[] | undefined>> };

/** Vercel functions accept about 4.5 MB; stay below it. */
const DEFAULT_MAX_BODY = 4_000_000;
const UNSAFE = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const HEADERS = { 'Cache-Control': 'no-store' } as const;

export const ok = <T>(data: T) => ({ ok: true as const, data });
export const fail = (error: ErrorBody) => ({ ok: false as const, error });

function queryObject(url: URL): Record<string, string | string[]> {
  const out: Record<string, string | string[]> = {};
  for (const key of new Set(url.searchParams.keys())) {
    const all = url.searchParams.getAll(key);
    out[key] = all.length > 1 ? all : all[0]!;
  }
  return out;
}

async function readBody(request: Request, limit: number): Promise<string> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > limit) throw new AppError('payload_too_large', { maxBytes: limit }, 413);
  const reader = request.body?.getReader();
  if (!reader) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      // Do not await: on a cloned (tee'd) body the cancel only settles once the other branch is cancelled too.
      void reader.cancel().catch(() => undefined);
      throw new AppError('payload_too_large', { maxBytes: limit }, 413);
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

/**
 * Wraps a Next.js route handler. Order: sign-in check, origin check (writes), permission, rate limit, body size,
 * idempotency claim, zod validation, handler, answer envelope `{ ok, data } | { ok: false, error: { code, params } }`.
 * Business errors (anything with a snake_case `code`, e.g. InventoryError) become `error.code` with their own status.
 */
export function apiRoute<B extends Schema | undefined = undefined, Q extends Schema | undefined = undefined, P extends Schema | undefined = undefined, A extends 'required' | 'public' = 'required'>(
  options: RouteOptions<B, Q, P, A>,
  handler: RouteHandler<Out<B>, Out<Q>, Out<P>, UserOf<A>>,
) {
  if (options.auth === 'public' && (options.permission || options.anyOf)) throw new Error('public_route_with_permission');
  return async function route(request: Request, nextContext?: NextContext): Promise<Response> {
    const started = Date.now();
    const requestId = newId();
    const now = new Date();
    const method = request.method.toUpperCase();
    const path = new URL(request.url).pathname;
    let user: SessionUser | null = null;
    let replay = false;
    let claim: string | null = null;

    const respond = (status: number, body: unknown, extra: Record<string, string> = {}) => {
      const code = (body as { error?: { code?: string } }).error?.code;
      logRequest({ requestId, method, route: path, status, ms: Date.now() - started, userId: user?.id ?? null, code, replay });
      return Response.json(body, { status, headers: { ...HEADERS, 'X-Request-Id': requestId, ...extra } });
    };

    try {
      if (options.auth !== 'public') {
        user = await userFromRequest(request, now);
        if (!user) throw new AppError('unauthorized', {}, 401);
        if (user.mustChangePassword && !options.allowPasswordChange) throw new AppError('password_change_required', {}, 403);
      } else {
        user = await userFromRequest(request, now);
      }

      const unsafe = UNSAFE.has(method);
      if (unsafe && !options.skipOriginCheck) {
        const h = request.headers;
        const trusted = isTrustedOrigin({
          method, origin: h.get('origin'), referer: h.get('referer'), secFetchSite: h.get('sec-fetch-site'),
          host: h.get('host'), forwardedHost: h.get('x-forwarded-host'), allowed: [serverEnv().PUBLIC_BASE_URL],
        });
        if (!trusted) throw new AppError('forbidden_origin', {}, 403);
      }

      if (user && (options.permission || options.anyOf)) {
        const allowed = options.permission ? userCan(user, options.permission) : options.anyOf!.some((p) => userCan(user!, p));
        if (!allowed) throw new AppError('forbidden', { permission: options.permission ?? options.anyOf!.join(',') }, 403);
      }

      const ip = clientIp(request.headers);
      if (options.rateLimit) {
        const { limit, windowSeconds, per = user ? 'user' : 'ip', name = `${method} ${path}` } = options.rateLimit;
        const result = await rateLimit(db, { key: `${name}|${per === 'user' && user ? user.id : ip}`, limit, windowSeconds, now });
        if (!result.allowed) throw Object.assign(new AppError('rate_limited', { retryAfterSeconds: result.retryAfterSeconds }, 429), { retryAfter: result.retryAfterSeconds });
      }

      const bodyText = unsafe && !options.raw ? await readBody(request.clone(), options.maxBodyBytes ?? DEFAULT_MAX_BODY) : '';
      if (unsafe && options.raw) {
        const declared = Number(request.headers.get('content-length') ?? 0);
        if (declared > (options.maxBodyBytes ?? DEFAULT_MAX_BODY)) throw new AppError('payload_too_large', { maxBytes: options.maxBodyBytes ?? DEFAULT_MAX_BODY }, 413);
      }

      // Read-only window while the data moves to another server. Offline queues keep their entries and retry a 503.
      if (unsafe && !exemptFromMaintenance(path) && (await maintenanceOn(db))) throw new AppError('maintenance_mode', {}, 503);

      const header = request.headers.get(MUTATION_HEADER);
      if (header !== null && !isMutationId(header)) throw new AppError('invalid_mutation_id', {}, 400);
      const mutationId = header;
      if (mutationId && unsafe && options.idempotent !== false) {
        const hash = await requestHash(method, path, options.raw ? `${request.headers.get('content-type')}|${request.headers.get('content-length')}` : bodyText);
        const begin = await beginMutation(db, { id: mutationId, userId: user?.id ?? null, route: path, hash, now });
        if (begin.kind === 'replay') { replay = true; return respond(begin.status, begin.body, { 'X-Idempotent-Replay': 'true' }); }
        if (begin.kind === 'in_progress') throw new AppError('mutation_in_progress', {}, 409);
        if (begin.kind === 'reused') throw new AppError('mutation_id_reused', {}, 422);
        claim = mutationId;
      }

      let json: unknown;
      if (bodyText) {
        try { json = JSON.parse(bodyText); } catch { throw new AppError('invalid_json', {}, 400); }
      }
      const parse = <S extends Schema | undefined>(schema: S, value: unknown) => (schema ? schema.parse(value) : undefined) as Out<S>;
      const routeParams = nextContext?.params ? await nextContext.params : {};
      const body = parse(options.body, json ?? (options.body ? {} : undefined)) as Out<B>;
      const query = parse(options.query, queryObject(new URL(request.url))) as Out<Q>;
      const params = parse(options.params, routeParams) as Out<P>;

      const actor: Actor = { userId: user?.id ?? null, label: user?.fullName ?? 'system', can: (permission) => userCan(user, permission) };
      const build = (tx: Tx): RouteContext<Out<B>, Out<Q>, Out<P>, UserOf<A>> => ({
        request, user: user as unknown as UserOf<A>, actor, body, query, params, tx, now, ip, requestId, mutationId,
      });
      const successStatus = options.successStatus ?? 200;

      const result = options.withTx
        ? await withTx(async (tx) => {
            const value = await handler(build(tx));
            if (claim && !(value instanceof Response)) await storeResponse(tx, claim, successStatus, ok(value ?? null));
            return value;
          })
        : await handler(build(db as unknown as Tx));

      if (result instanceof Response) {
        if (claim) await releaseMutation(db, claim);
        logRequest({ requestId, method, route: path, status: result.status, ms: Date.now() - started, userId: user?.id ?? null });
        return result;
      }
      const envelope = ok(result ?? null);
      if (claim && !options.withTx) await storeResponse(db, claim, successStatus, envelope);
      return respond(successStatus, envelope);
    } catch (error) {
      const mapped = mapError(error);
      const body = fail(mapped.body);
      if (claim) {
        try {
          if (isStorable(mapped.status, mapped.body.code)) await storeResponse(db, claim, mapped.status, body);
          else await releaseMutation(db, claim);
        } catch { /* the claim expires on its own */ }
      }
      const retryAfter = (error as { retryAfter?: number }).retryAfter;
      if (mapped.unexpected) {
        logRequest({ requestId, method, route: path, status: 500, ms: Date.now() - started, userId: user?.id ?? null, code: 'server_error', error: describeError(error) });
        await recordError(`${method} ${path}`, error, requestId);
        return Response.json(body, { status: 500, headers: { ...HEADERS, 'X-Request-Id': requestId } });
      }
      return respond(mapped.status, body, retryAfter ? { 'Retry-After': String(retryAfter) } : {});
    }
  };
}
