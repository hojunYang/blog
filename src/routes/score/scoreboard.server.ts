import { getDb } from '#lib/server/db.ts';
import { TEAM_IDS, type TeamId } from './teams';

export { TEAM_IDS, type TeamId } from './teams';
export type Scoreboard = { scores: Record<TeamId, number>; names: Record<TeamId, string> };

const subscribers = new Set<() => void>();
let poll: ReturnType<typeof setInterval> | undefined;
let lastScoreboard: string;

function isTeamId(teamId: string): teamId is TeamId {
	return TEAM_IDS.includes(teamId as TeamId);
}

export function getScores(): Scoreboard {
	const rows = getDb().prepare('SELECT team_id, score, team_name FROM scoreboard_scores ORDER BY team_id').all();
	const scoreboard: Scoreboard = { scores: {} as Scoreboard['scores'], names: {} as Scoreboard['names'] };
	for (const row of rows) {
		const id = String(row.team_id);
		if (isTeamId(id)) {
			scoreboard.scores[id] = Number(row.score);
			scoreboard.names[id] = String(row.team_name);
		}
	}
	return scoreboard;
}

export function changeScore(teamId: string, amount: number): Scoreboard {
	if (!isTeamId(teamId) || !Number.isSafeInteger(amount) || amount === 0) throw new Error('Invalid score update');
	getDb().prepare(
		`UPDATE scoreboard_scores SET score = score + ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
		 WHERE team_id = ?`
	).run(amount, teamId);
	return getScores();
}

export function setScore(teamId: string, score: unknown): Scoreboard {
	if (!isTeamId(teamId) || typeof score !== 'number' || !Number.isSafeInteger(score)) {
		throw new Error('Invalid score');
	}
	getDb().prepare(
		`UPDATE scoreboard_scores SET score = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
		 WHERE team_id = ?`
	).run(score, teamId);
	return getScores();
}

export function renameTeam(teamId: string, name: unknown): Scoreboard {
	if (!isTeamId(teamId) || typeof name !== 'string') throw new Error('Invalid team name');
	const trimmedName = name.trim();
	if (!trimmedName || trimmedName.length > 30) throw new Error('Invalid team name');
	getDb().prepare(
		`UPDATE scoreboard_scores SET team_name = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
		 WHERE team_id = ?`
	).run(trimmedName, teamId);
	return getScores();
}

export function resetScores(): Scoreboard {
	getDb().exec("UPDATE scoreboard_scores SET score = 0, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')");
	return getScores();
}

export function subscribeToScoreChanges(subscriber: () => void): () => void {
	if (!poll) {
		lastScoreboard = JSON.stringify(getScores());
		// SQLite has no LISTEN/NOTIFY. Read committed scores while an SSE client is connected.
		poll = setInterval(() => {
			let current: string;
			try {
				current = JSON.stringify(getScores());
			} catch {
				return;
			}
			if (lastScoreboard === current) return;
			lastScoreboard = current;
			for (const notify of subscribers) notify();
		}, 1000);
	}

	subscribers.add(subscriber);
	return () => {
		subscribers.delete(subscriber);
		if (subscribers.size === 0) {
			clearInterval(poll);
			poll = undefined;
		}
	};
}
