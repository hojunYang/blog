import { error, json, type RequestHandler } from '@sveltejs/kit';
import { getPostMetadata } from '#lib/server/posts.ts';
import { ensureSameOrigin, recordLikeForEvent } from '#lib/server/metrics.ts';

export const POST: RequestHandler = async (event) => {
	ensureSameOrigin(event);

	const postId = event.params.id;
	if (!postId) {
		throw error(400, '잘못된 포스트 ID입니다');
	}

	const post = getPostMetadata(postId);
	if (!post) {
		throw error(404, '포스트를 찾을 수 없습니다');
	}

	const result = await recordLikeForEvent(event, postId);
	return json(result);
};
