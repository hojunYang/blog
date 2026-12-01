import { compare, hash } from 'bcryptjs';
import { getDb } from '#lib/server/db.ts';
import type { PostComment } from '#lib/types.ts';

const AUTHOR_NAME_MAX_LENGTH = 40;
const CONTENT_MAX_LENGTH = 5000;
const PASSWORD_MAX_LENGTH = 128;

type ValidationResult<T> = { ok: true; value: T } | { ok: false; message: string };

type CommentRow = {
	id: number;
	post_id: string;
	author_name: string;
	content: string;
	created_at: string;
	updated_at: string;
};

type CreateCommentInput = {
	authorName: string;
	password: string;
	content: string;
};

type UpdateCommentInput = {
	password: string;
	content: string;
};

type DeleteCommentInput = {
	password: string;
};

export type CreateCommentResult =
	| { status: 'created'; comment: PostComment }
	| { status: 'invalid_input'; message: string }
	| { status: 'db_unavailable' }
	| { status: 'failed' };

export type UpdateCommentResult =
	| { status: 'updated'; comment: PostComment }
	| { status: 'invalid_input'; message: string }
	| { status: 'invalid_password' }
	| { status: 'not_found' }
	| { status: 'db_unavailable' }
	| { status: 'failed' };

export type DeleteCommentResult =
	| { status: 'deleted' }
	| { status: 'invalid_input'; message: string }
	| { status: 'invalid_password' }
	| { status: 'not_found' }
	| { status: 'db_unavailable' }
	| { status: 'failed' };

function mapCommentRow(row: CommentRow): PostComment {
	return {
		id: row.id,
		postId: row.post_id,
		authorName: row.author_name,
		content: row.content,
		createdAt: row.created_at,
		updatedAt: row.updated_at
	};
}

function validateTextField(
	value: unknown,
	label: string,
	options: {
		maxLength: number;
		trim: boolean;
	}
): ValidationResult<string> {
	if (typeof value !== 'string') {
		return { ok: false, message: `${label}은(는) 문자열이어야 합니다` };
	}

	const normalized = options.trim ? value.trim() : value;
	const emptyCheckValue = options.trim ? normalized : value.trim();
	if (emptyCheckValue.length === 0) {
		return { ok: false, message: `${label}을(를) 입력해주세요` };
	}

	if (normalized.length > options.maxLength) {
		return { ok: false, message: `${label}은(는) ${options.maxLength}자 이하여야 합니다` };
	}

	return { ok: true, value: normalized };
}

function validateCreateInput(raw: unknown): ValidationResult<CreateCommentInput> {
	if (!raw || typeof raw !== 'object') {
		return { ok: false, message: '요청 본문이 올바르지 않습니다' };
	}

	const payload = raw as Record<string, unknown>;
	const authorName = validateTextField(payload.authorName, '이름', {
		maxLength: AUTHOR_NAME_MAX_LENGTH,
		trim: true
	});
	if (!authorName.ok) return authorName;

	const password = validateTextField(payload.password, '비밀번호', {
		maxLength: PASSWORD_MAX_LENGTH,
		trim: false
	});
	if (!password.ok) return password;

	const content = validateTextField(payload.content, '댓글', {
		maxLength: CONTENT_MAX_LENGTH,
		trim: true
	});
	if (!content.ok) return content;

	return {
		ok: true,
		value: {
			authorName: authorName.value,
			password: password.value,
			content: content.value
		}
	};
}

function validateUpdateInput(raw: unknown): ValidationResult<UpdateCommentInput> {
	if (!raw || typeof raw !== 'object') {
		return { ok: false, message: '요청 본문이 올바르지 않습니다' };
	}

	const payload = raw as Record<string, unknown>;
	const password = validateTextField(payload.password, '비밀번호', {
		maxLength: PASSWORD_MAX_LENGTH,
		trim: false
	});
	if (!password.ok) return password;

	const content = validateTextField(payload.content, '댓글', {
		maxLength: CONTENT_MAX_LENGTH,
		trim: true
	});
	if (!content.ok) return content;

	return {
		ok: true,
		value: {
			password: password.value,
			content: content.value
		}
	};
}

function validateDeleteInput(raw: unknown): ValidationResult<DeleteCommentInput> {
	if (!raw || typeof raw !== 'object') {
		return { ok: false, message: '요청 본문이 올바르지 않습니다' };
	}

	const payload = raw as Record<string, unknown>;
	const password = validateTextField(payload.password, '비밀번호', {
		maxLength: PASSWORD_MAX_LENGTH,
		trim: false
	});
	if (!password.ok) return password;

	return {
		ok: true,
		value: {
			password: password.value
		}
	};
}

function isValidCommentId(commentId: number): boolean {
	return Number.isInteger(commentId) && commentId > 0;
}

const ACTIVE_COMMENT = 'id = ? AND post_id = ? AND deleted_at IS NULL';
const COMMENT_COLUMNS = 'id, post_id, author_name, content, created_at, updated_at';

function getPasswordHash(db: ReturnType<typeof getDb>, commentId: number, postId: string) {
	return db.prepare(`SELECT password_hash FROM post_comments WHERE ${ACTIVE_COMMENT}`)
		.get(commentId, postId)?.password_hash as string | undefined;
}

export async function getCommentsForPost(postId: string): Promise<PostComment[]> {
	try {
		const rows = getDb().prepare(
			`SELECT ${COMMENT_COLUMNS} FROM post_comments
			 WHERE post_id = ? AND deleted_at IS NULL ORDER BY created_at DESC, id DESC`
		).all(postId) as CommentRow[];
		return rows.map(mapCommentRow);
	} catch {
		return [];
	}
}

export async function createCommentForPost(postId: string, raw: unknown): Promise<CreateCommentResult> {
	const input = validateCreateInput(raw);
	if (!input.ok) {
		return { status: 'invalid_input', message: input.message };
	}

	let db: ReturnType<typeof getDb> | undefined;
	try {
		db = getDb();
		const passwordHash = await hash(input.value.password, 12);
		const row = db.prepare(
			`INSERT INTO post_comments (post_id, author_name, password_hash, content)
			 VALUES (?, ?, ?, ?) RETURNING ${COMMENT_COLUMNS}`
		).get(postId, input.value.authorName, passwordHash, input.value.content) as CommentRow;
		return { status: 'created', comment: mapCommentRow(row) };
	} catch {
		return { status: db ? 'failed' : 'db_unavailable' };
	}
}

export async function updateCommentForPost(postId: string, commentId: number, raw: unknown): Promise<UpdateCommentResult> {
	if (!isValidCommentId(commentId)) {
		return { status: 'invalid_input', message: '잘못된 댓글 ID입니다' };
	}

	const input = validateUpdateInput(raw);
	if (!input.ok) {
		return { status: 'invalid_input', message: input.message };
	}

	let db: ReturnType<typeof getDb> | undefined;
	try {
		db = getDb();
		const passwordHash = getPasswordHash(db, commentId, postId);
		if (!passwordHash) return { status: 'not_found' };
		if (!(await compare(input.value.password, passwordHash))) return { status: 'invalid_password' };

		const row = db.prepare(
			`UPDATE post_comments SET content = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
			 WHERE ${ACTIVE_COMMENT} AND password_hash = ? RETURNING ${COMMENT_COLUMNS}`
		).get(input.value.content, commentId, postId, passwordHash) as CommentRow | undefined;
		return row ? { status: 'updated', comment: mapCommentRow(row) } : { status: 'not_found' };
	} catch {
		return { status: db ? 'failed' : 'db_unavailable' };
	}
}

export async function deleteCommentForPost(postId: string, commentId: number, raw: unknown): Promise<DeleteCommentResult> {
	if (!isValidCommentId(commentId)) {
		return { status: 'invalid_input', message: '잘못된 댓글 ID입니다' };
	}

	const input = validateDeleteInput(raw);
	if (!input.ok) {
		return { status: 'invalid_input', message: input.message };
	}

	let db: ReturnType<typeof getDb> | undefined;
	try {
		db = getDb();
		const passwordHash = getPasswordHash(db, commentId, postId);
		if (!passwordHash) return { status: 'not_found' };
		if (!(await compare(input.value.password, passwordHash))) return { status: 'invalid_password' };

		const result = db.prepare(
			`UPDATE post_comments
			 SET deleted_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now'),
			     updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
			 WHERE ${ACTIVE_COMMENT} AND password_hash = ?`
		).run(commentId, postId, passwordHash);
		return result.changes > 0 ? { status: 'deleted' } : { status: 'not_found' };
	} catch {
		return { status: db ? 'failed' : 'db_unavailable' };
	}
}
