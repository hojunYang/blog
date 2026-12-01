import { createHmac, randomUUID } from 'node:crypto';
import { error, type RequestEvent } from '@sveltejs/kit';
import { VISITOR_HASH_SECRET } from '$app/env/private';
import { getDb, transaction } from '#lib/server/db.ts';
import type { MetricEventResult, PostMetrics } from '#lib/types.ts';

const VISITOR_COOKIE_NAME = 'visitor_id';
const VIEW_WINDOW_HOURS = 24;

function getHashSecret(): string {
	return VISITOR_HASH_SECRET;
}

function hashValue(value: string): string {
	return createHmac('sha256', getHashSecret()).update(value).digest('hex');
}

function getClientIp(event: RequestEvent): string {
	const forwarded = event.request.headers.get('x-forwarded-for');
	if (forwarded) {
		return forwarded.split(',')[0].trim();
	}

	const realIp = event.request.headers.get('x-real-ip');
	if (realIp) {
		return realIp;
	}

	try {
		return event.getClientAddress();
	} catch {
		return '0.0.0.0';
	}
}

export function ensureSameOrigin(event: RequestEvent): void {
	const origin = event.request.headers.get('origin');
	if (!origin) return;
	if (origin !== event.url.origin) {
		throw error(403, 'Invalid origin');
	}
}

export function ensureVisitorIdCookie(event: RequestEvent): string {
	let visitorId = event.cookies.get(VISITOR_COOKIE_NAME);
	if (!visitorId) {
		visitorId = randomUUID();
		event.cookies.set(VISITOR_COOKIE_NAME, visitorId, {
			path: '/',
			httpOnly: true,
			sameSite: 'lax',
			secure: process.env.NODE_ENV === 'production',
			maxAge: 60 * 60 * 24 * 365
		});
	}
	return visitorId;
}

export function computeFingerprint(event: RequestEvent): string {
	const visitorId = ensureVisitorIdCookie(event);
	const ipHash = hashValue(getClientIp(event));
	return hashValue(`${visitorId}:${ipHash}`);
}

function emptyMetrics(postId: string): PostMetrics {
	return {
		postId,
		likes: 0,
		views: 0,
		likedByMe: false
	};
}

function getMetricsByFingerprint(postId: string, fingerprint: string): PostMetrics {
	const db = getDb();
	const row = db.prepare(
		`SELECT likes_count, views_count,
		        EXISTS(SELECT 1 FROM post_likes WHERE post_id = ? AND fingerprint = ?) AS liked_by_me
		 FROM post_metrics WHERE post_id = ?`
	).get(postId, fingerprint, postId);
	return {
		postId,
		likes: Number(row?.likes_count ?? 0),
		views: Number(row?.views_count ?? 0),
		likedByMe: Boolean(row?.liked_by_me)
	};
}

export async function getMetricsForEvent(event: RequestEvent, postId: string): Promise<PostMetrics> {
	const fingerprint = computeFingerprint(event);
	try {
		return getMetricsByFingerprint(postId, fingerprint);
	} catch {
		return emptyMetrics(postId);
	}
}

export async function recordLikeForEvent(event: RequestEvent, postId: string): Promise<MetricEventResult> {
	const fingerprint = computeFingerprint(event);

	try {
		const db = getDb();
		return transaction(db, () => {
			const deleted = db.prepare('DELETE FROM post_likes WHERE post_id = ? AND fingerprint = ?')
				.run(postId, fingerprint);
			const wasLiked = deleted.changes > 0;
			if (!wasLiked) {
				db.prepare('INSERT INTO post_likes (post_id, fingerprint) VALUES (?, ?)')
					.run(postId, fingerprint);
			}

			db.prepare('INSERT INTO post_metrics (post_id) VALUES (?) ON CONFLICT (post_id) DO NOTHING')
				.run(postId);
			db.prepare(
				`UPDATE post_metrics SET likes_count = max(likes_count + ?, 0),
				        updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
				 WHERE post_id = ?`
			).run(wasLiked ? -1 : 1, postId);
			return { counted: true, metrics: getMetricsByFingerprint(postId, fingerprint) };
		});
	} catch {
		return { counted: false, metrics: emptyMetrics(postId) };
	}
}

export async function recordViewForEvent(event: RequestEvent, postId: string): Promise<MetricEventResult> {
	const fingerprint = computeFingerprint(event);

	try {
		const db = getDb();
		return transaction(db, () => {
			const view = db.prepare(
				`INSERT INTO post_view_windows (post_id, fingerprint, last_viewed_at)
				 VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
				 ON CONFLICT (post_id, fingerprint) DO UPDATE SET last_viewed_at = excluded.last_viewed_at
				 WHERE julianday(last_viewed_at) < julianday('now', ?)`
			).run(postId, fingerprint, `-${VIEW_WINDOW_HOURS} hours`);
			const counted = view.changes > 0;
			if (counted) {
				db.prepare(
					`INSERT INTO post_metrics (post_id, views_count) VALUES (?, 1)
					 ON CONFLICT (post_id) DO UPDATE SET
					     views_count = views_count + 1, updated_at = excluded.updated_at`
				).run(postId);
			}
			return {
				counted,
				metrics: { ...getMetricsByFingerprint(postId, fingerprint), viewCountedThisRequest: counted }
			};
		});
	} catch {
		return { counted: false, metrics: emptyMetrics(postId) };
	}
}
