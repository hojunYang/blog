import { buildGraphData, getRecentPosts } from '#lib/server/posts.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async () => {
	const recentPosts = getRecentPosts(6);
	const graph = buildGraphData();

	return {
		recentPosts,
		graph
	};
};
