import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { SQLITE_PATH } from '$app/env/private';
import schema from '../../../sql/schema.sql?raw';

let db: DatabaseSync | undefined;

export function getDb(): DatabaseSync {
	if (db) return db;

	const path = SQLITE_PATH;
	mkdirSync(dirname(path), { recursive: true, mode: 0o700 });
	const connection = new DatabaseSync(path);
	try {
		connection.exec('PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL; BEGIN IMMEDIATE');
		connection.exec(schema);
		connection.exec('COMMIT');
	} catch (error) {
		connection.close();
		throw error;
	}

	db = connection;
	return db;
}

export function transaction<T>(db: DatabaseSync, write: () => T): T {
	db.exec('BEGIN IMMEDIATE');
	try {
		const result = write();
		db.exec('COMMIT');
		return result;
	} catch (error) {
		db.exec('ROLLBACK');
		throw error;
	}
}
