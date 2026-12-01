import { getAllPostsMetadata } from '#lib/server/posts.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const posts = getAllPostsMetadata();

	return {
		posts
	};
};
