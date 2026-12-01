import { defineEnvVars } from '@sveltejs/kit/env';

export const variables = defineEnvVars({
	SQLITE_PATH: { schema: (value) => value || 'data/blog.sqlite' },
	VISITOR_HASH_SECRET: { schema: (value) => value || 'dev-only-secret' }
});
