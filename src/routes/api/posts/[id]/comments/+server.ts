import { error, json, type RequestHandler } from '@sveltejs/kit';
import { getPostMetadata } from '#lib/server/posts.ts';
import { createCommentForPost, getCommentsForPost } from '#lib/server/comments.ts';
import { ensureSameOrigin } from '#lib/server/metrics.ts';

function ensurePostExists(postId: string): void {
	const post = getPostMetadata(postId);
	if (!post) {
		throw error(404, '포스트를 찾을 수 없습니다');
	}
}

export const GET: RequestHandler = async (event) => {
	const postId = event.params.id;
	if (!postId) {
		throw error(400, '잘못된 포스트 ID입니다');
	}

	ensurePostExists(postId);
	const comments = await getCommentsForPost(postId);
	return json({ comments });
};

export const POST: RequestHandler = async (event) => {
	ensureSameOrigin(event);

	const postId = event.params.id;
	if (!postId) {
		throw error(400, '잘못된 포스트 ID입니다');
	}

	ensurePostExists(postId);

	let body: unknown;
	try {
		body = await event.request.json();
	} catch {
		throw error(400, '요청 본문이 올바른 JSON 형식이 아닙니다');
	}

	const result = await createCommentForPost(postId, body);
	if (result.status === 'invalid_input') {
		throw error(400, result.message);
	}
	if (result.status === 'db_unavailable') {
		throw error(503, '댓글 데이터베이스에 연결할 수 없습니다');
	}
	if (result.status === 'failed') {
		throw error(500, '댓글 등록 중 오류가 발생했습니다');
	}

	return json({ comment: result.comment }, { status: 201 });
};
