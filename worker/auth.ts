import { IRequest } from 'itty-router'
import { Environment } from './environment'

/**
 * Cheap protection for the four API routes that spend money or make outbound
 * requests: /stream, /tts, /transcribe and /fetch.
 *
 * - If `ACCESS_TOKEN` is set, requests must carry `Authorization: Bearer <token>`.
 * - If `ALLOWED_ORIGINS` is set, the request's Origin must be in that list.
 *   Otherwise browsers may only call from the worker's own origin.
 * - In local dev (localhost or 127.0.0.1) the origin check is skipped entirely,
 *   even when `ALLOWED_ORIGINS` is set. ACCESS_TOKEN still applies there.
 *
 * Returns a Response to send back if the request is rejected, or null if OK.
 */
export function checkAccess(request: IRequest, env: Environment): Response | null {
	const url = new URL(request.url)
	const isLocalDev = url.hostname === 'localhost' || url.hostname === '127.0.0.1'

	const origin = request.headers.get('Origin')
	if (origin && !isLocalDev) {
		let ok = false
		if (env.ALLOWED_ORIGINS) {
			const allowed = env.ALLOWED_ORIGINS.split(',')
				.map((o) => o.trim())
				.filter(Boolean)
			ok = allowed.includes(origin)
		} else {
			// Same host as the worker itself (scheme-insensitive: proxies may rewrite it).
			try {
				ok = new URL(origin).host === url.host
			} catch {
				ok = false
			}
		}
		if (!ok) return new Response('Origin not allowed', { status: 403 })
	}

	if (env.ACCESS_TOKEN) {
		const header = request.headers.get('Authorization') ?? ''
		const token = header.startsWith('Bearer ') ? header.slice(7).trim() : ''
		if (!token || !timingSafeEqual(token, env.ACCESS_TOKEN)) {
			return new Response('Access token required. Add it in the voice settings drawer.', {
				status: 401,
			})
		}
	}

	return null
}

function timingSafeEqual(a: string, b: string) {
	if (a.length !== b.length) return false
	let diff = 0
	for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
	return diff === 0
}

/** Stable id for the caller's session, used to give each browser tab its own Durable Object. */
export function getSessionId(request: IRequest): string {
	const id = request.headers.get('x-session-id') ?? ''
	// Only accept a simple token so it can't be abused as a path or key.
	return /^[A-Za-z0-9_-]{8,64}$/.test(id) ? id : 'anonymous'
}
