CREATE TABLE IF NOT EXISTS post_metrics (
	post_id TEXT PRIMARY KEY,
	likes_count INTEGER NOT NULL DEFAULT 0,
	views_count INTEGER NOT NULL DEFAULT 0,
	updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS post_likes (
	post_id TEXT NOT NULL,
	fingerprint TEXT NOT NULL,
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	PRIMARY KEY (post_id, fingerprint)
);

CREATE TABLE IF NOT EXISTS post_view_windows (
	post_id TEXT NOT NULL,
	fingerprint TEXT NOT NULL,
	last_viewed_at TEXT NOT NULL,
	PRIMARY KEY (post_id, fingerprint)
);

CREATE INDEX IF NOT EXISTS idx_post_likes_post_id ON post_likes (post_id);
CREATE INDEX IF NOT EXISTS idx_post_view_windows_post_id ON post_view_windows (post_id);

CREATE TABLE IF NOT EXISTS post_comments (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	post_id TEXT NOT NULL,
	author_name TEXT NOT NULL,
	password_hash TEXT NOT NULL,
	content TEXT NOT NULL,
	created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
	deleted_at TEXT NULL,
	CONSTRAINT chk_post_comments_author_name_not_blank
		CHECK (length(trim(author_name)) BETWEEN 1 AND 40),
	CONSTRAINT chk_post_comments_content_not_blank
		CHECK (length(trim(content)) BETWEEN 1 AND 5000)
);

CREATE INDEX IF NOT EXISTS idx_post_comments_post_id_created_at
	ON post_comments (post_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_post_comments_active_post_id_created_at
	ON post_comments (post_id, created_at DESC)
	WHERE deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS scoreboard_scores (
	team_id TEXT PRIMARY KEY,
	score INTEGER NOT NULL DEFAULT 0,
	team_name TEXT NOT NULL DEFAULT '',
	updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

INSERT INTO scoreboard_scores (team_id, score, team_name) VALUES
	('coral', 0, '팀 1'),
	('sky', 0, '팀 2'),
	('violet', 0, '팀 3'),
	('green', 0, '팀 4')
ON CONFLICT (team_id) DO NOTHING;
