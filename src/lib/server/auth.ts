import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import type { Cookies } from '@sveltejs/kit';
import { Google } from 'arctic';
import { getDb } from '$lib/server/db';

const scryptAsync = promisify(crypto.scrypt);

export type SessionUser = NonNullable<App.Locals['user']>;

const SESSION_COOKIE = 'kutubuku_session';
const SESSION_MAX_AGE = 60 * 60 * 24 * 30; // 30 days
const OAUTH_PREFIX = 'oauth:google:';
export const MAX_PASSWORD_LENGTH = 128;

let cachedDotEnv: Map<string, string> | null = null;
let warnedDevSecret = false;

function loadDotEnvOnce(): Map<string, string> {
	if (cachedDotEnv) return cachedDotEnv;
	const map = new Map<string, string>();
	try {
		const envPath = path.resolve(process.cwd(), '.env');
		if (fs.existsSync(envPath)) {
			const content = fs.readFileSync(envPath, 'utf-8');
			for (const line of content.split(/\r?\n/)) {
				const trimmed = line.trim();
				if (!trimmed || trimmed.startsWith('#')) continue;
				const eqIdx = trimmed.indexOf('=');
				if (eqIdx <= 0) continue;
				const k = trimmed.slice(0, eqIdx).trim();
				const v = trimmed.slice(eqIdx + 1).trim().replace(/^["']|["']$/g, '');
				if (k && v) map.set(k, v);
			}
		}
	} catch {
		// Ignore fs errors in serverless environments
	}
	cachedDotEnv = map;
	return map;
}

function readEnv(key: string): string | undefined {
	const direct = process.env[key]?.trim();
	if (direct) return direct;
	return loadDotEnvOnce().get(key);
}

// In-memory fallback store when DATABASE_URL is not configured (dev/mock mode)
interface MockUserRecord {
	userId: string;
	userName: string;
	userEmail: string;
	role: 'user' | 'admin';
	passwordHash: string;
	timezone: string;
	maxConcurrentBooks: number;
	onboarded: boolean;
}

const mockUsers = new Map<string, MockUserRecord>();

function getAuthSecret(): string {
	const secret = readEnv('AUTH_SECRET');
	if (secret) return secret;
	if (process.env.NODE_ENV === 'production') {
		throw new Error('AUTH_SECRET environment variable must be set in production.');
	}
	if (!warnedDevSecret) {
		warnedDevSecret = true;
		console.warn('[kutubuku/auth] AUTH_SECRET is not set; using local development fallback.');
	}
	return 'kutubuku-dev-secret-change-in-production';
}

export function isGoogleAuthConfigured(): boolean {
	return Boolean(readEnv('GOOGLE_CLIENT_ID') && readEnv('GOOGLE_CLIENT_SECRET'));
}

export function getGoogleClient(origin: string): Google | null {
	const clientId = readEnv('GOOGLE_CLIENT_ID');
	const clientSecret = readEnv('GOOGLE_CLIENT_SECRET');
	if (!clientId || !clientSecret) return null;

	const redirectUri = readEnv('GOOGLE_REDIRECT_URI') || `${origin}/auth/google/callback`;
	return new Google(clientId, clientSecret, redirectUri);
}

// --- Password Hashing (Async Node built-in scrypt) ---

async function hashPassword(password: string): Promise<string> {
	const salt = crypto.randomBytes(16).toString('hex');
	const derived = (await scryptAsync(password, salt, 64)) as Buffer;
	return `scrypt:${salt}:${derived.toString('hex')}`;
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
	if (!storedHash || storedHash.startsWith(OAUTH_PREFIX)) return false;
	if (password.length > MAX_PASSWORD_LENGTH) return false;
	const parts = storedHash.split(':');
	if (parts.length !== 3 || parts[0] !== 'scrypt') return false;

	const [, salt, keyHex] = parts;
	const derived = (await scryptAsync(password, salt, 64)) as Buffer;
	const expected = Buffer.from(keyHex, 'hex');
	if (derived.length !== expected.length) return false;
	return crypto.timingSafeEqual(derived, expected);
}

// --- Signed Session Cookies (HMAC-SHA256, no extra DB table needed) ---

function signPayload(payloadB64: string): string {
	return crypto.createHmac('sha256', getAuthSecret()).update(payloadB64).digest('base64url');
}

export function createSessionCookie(cookies: Cookies, userId: string, secure: boolean) {
	const payload = JSON.stringify({
		uid: userId.trim(),
		exp: Date.now() + SESSION_MAX_AGE * 1000
	});
	const payloadB64 = Buffer.from(payload).toString('base64url');
	const token = `${payloadB64}.${signPayload(payloadB64)}`;

	cookies.set(SESSION_COOKIE, token, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure,
		maxAge: SESSION_MAX_AGE
	});
}

export function clearSessionCookie(cookies: Cookies) {
	cookies.delete(SESSION_COOKIE, { path: '/' });
}

export function readSessionUserId(cookies: Cookies): string | null {
	const token = cookies.get(SESSION_COOKIE);
	if (!token) return null;

	const dot = token.indexOf('.');
	if (dot === -1) return null;

	const payloadB64 = token.slice(0, dot);
	const sig = token.slice(dot + 1);
	let expectedSig: string;
	try {
		expectedSig = signPayload(payloadB64);
	} catch {
		return null;
	}

	const sigBuf = Buffer.from(sig);
	const expBuf = Buffer.from(expectedSig);
	if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
		return null;
	}

	try {
		const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as {
			uid?: string;
			exp?: number;
		};
		if (!parsed.uid || !parsed.exp || Date.now() > parsed.exp) return null;
		return parsed.uid;
	} catch {
		return null;
	}
}

// --- User Queries & Mutations (Postgres with Mock fallback) ---

async function generateNextId(prefix: 'US' | 'RC', table: 'app_user' | 'reading_challenge', col: string): Promise<string> {
	const sql = getDb();
	if (!sql) {
		const next = mockUsers.size + 100;
		return `${prefix}${String(next).padStart(8, '0')}`;
	}
	const [row] = await sql.unsafe(
		`SELECT COALESCE(MAX(SUBSTRING(${col} FROM 3)::int), 0) AS max_num FROM ${table}`
	);
	const nextNum = Number(row?.max_num ?? 0) + 1;
	return `${prefix}${String(nextNum).padStart(8, '0')}`;
}

export async function findUserById(userId: string): Promise<SessionUser | null> {
	const cleanId = userId.trim();
	const sql = getDb();
	if (!sql) {
		const found = mockUsers.get(cleanId);
		if (!found) return null;
		return {
			userId: found.userId,
			userName: found.userName,
			userEmail: found.userEmail,
			role: found.role,
			timezone: found.timezone,
			maxConcurrentBooks: found.maxConcurrentBooks,
			onboarded: found.onboarded
		};
	}

	const [row] = await sql`
		SELECT
			u.userid AS "userId",
			u.username AS "userName",
			u.useremail AS "userEmail",
			COALESCE(u.role, 'user') AS "role",
			u.timezone,
			u.maxconcurrentbooks AS "maxConcurrentBooks",
			EXISTS (
				SELECT 1 FROM reading_challenge rc WHERE rc.userid = u.userid
			) AS "onboarded"
		FROM app_user u
		WHERE u.userid = ${cleanId}
		LIMIT 1
	`;
	if (!row) return null;

	return {
		userId: String(row.userId).trim(),
		userName: row.userName,
		userEmail: row.userEmail,
		role: row.role === 'admin' ? 'admin' : 'user',
		timezone: row.timezone,
		maxConcurrentBooks: Number(row.maxConcurrentBooks),
		onboarded: Boolean(row.onboarded)
	};
}

export async function authenticateManualUser(
	email: string,
	password: string
): Promise<{ user?: SessionUser; error?: string }> {
	const normalizedEmail = email.trim().toLowerCase();
	const sql = getDb();

	if (!sql) {
		const found = [...mockUsers.values()].find((u) => u.userEmail === normalizedEmail);
		if (!found) return { error: 'Invalid email or password.' };
		if (found.passwordHash.startsWith(OAUTH_PREFIX)) {
			return { error: 'This account uses Google Sign-In. Click "Continue with Google" instead.' };
		}
		if (!(await verifyPassword(password, found.passwordHash))) {
			return { error: 'Invalid email or password.' };
		}
		return {
			user: {
				userId: found.userId,
				userName: found.userName,
				userEmail: found.userEmail,
				role: found.role,
				timezone: found.timezone,
				maxConcurrentBooks: found.maxConcurrentBooks,
				onboarded: found.onboarded
			}
		};
	}

	const [row] = await sql`
		SELECT
			u.userid AS "userId",
			u.username AS "userName",
			u.useremail AS "userEmail",
			COALESCE(u.role, 'user') AS "role",
			u.passwordhash AS "passwordHash",
			u.timezone,
			u.maxconcurrentbooks AS "maxConcurrentBooks",
			EXISTS (
				SELECT 1 FROM reading_challenge rc WHERE rc.userid = u.userid
			) AS "onboarded"
		FROM app_user u
		WHERE LOWER(u.useremail) = ${normalizedEmail}
		LIMIT 1
	`;

	if (!row) return { error: 'Invalid email or password.' };
	if (String(row.passwordHash).startsWith(OAUTH_PREFIX)) {
		return { error: 'This account uses Google Sign-In. Click "Continue with Google" instead.' };
	}
	if (!(await verifyPassword(password, String(row.passwordHash)))) {
		return { error: 'Invalid email or password.' };
	}

	return {
		user: {
			userId: String(row.userId).trim(),
			userName: row.userName,
			userEmail: row.userEmail,
			role: row.role === 'admin' ? 'admin' : 'user',
			timezone: row.timezone,
			maxConcurrentBooks: Number(row.maxConcurrentBooks),
			onboarded: Boolean(row.onboarded)
		}
	};
}

export async function registerManualUser(input: {
	userName: string;
	userEmail: string;
	password: string;
}): Promise<{ user?: SessionUser; error?: string }> {
	const userName = input.userName.trim().slice(0, 100);
	const userEmail = input.userEmail.trim().toLowerCase().slice(0, 100);
	if (input.password.length > MAX_PASSWORD_LENGTH) {
		return { error: `Password must be at most ${MAX_PASSWORD_LENGTH} characters.` };
	}
	const passwordHash = await hashPassword(input.password);
	const sql = getDb();

	if (!sql) {
		const exists = [...mockUsers.values()].some((u) => u.userEmail === userEmail);
		if (exists) return { error: 'An account with this email already exists.' };

		const userId = await generateNextId('US', 'app_user', 'userid');
		const record: MockUserRecord = {
			userId,
			userName,
			userEmail,
			role: 'user',
			passwordHash,
			timezone: 'Asia/Jakarta',
			maxConcurrentBooks: 3,
			onboarded: false
		};
		mockUsers.set(userId, record);
		return {
			user: {
				userId,
				userName,
				userEmail,
				role: 'user',
				timezone: record.timezone,
				maxConcurrentBooks: record.maxConcurrentBooks,
				onboarded: false
			}
		};
	}

	const [existing] = await sql`
		SELECT userid FROM app_user WHERE LOWER(useremail) = ${userEmail} LIMIT 1
	`;
	if (existing) {
		return { error: 'An account with this email already exists.' };
	}

	const userId = await generateNextId('US', 'app_user', 'userid');
	await sql`
		INSERT INTO app_user (userid, username, useremail, passwordhash)
		VALUES (${userId}, ${userName}, ${userEmail}, ${passwordHash})
	`;

	return {
		user: {
			userId,
			userName,
			userEmail,
			role: 'user',
			timezone: 'Asia/Jakarta',
			maxConcurrentBooks: 3,
			onboarded: false
		}
	};
}

export async function findOrCreateGoogleUser(input: {
	googleSub: string;
	email: string;
	name: string;
}): Promise<{ user: SessionUser; isNew: boolean }> {
	const userEmail = input.email.trim().toLowerCase().slice(0, 100);
	const fallbackName = (input.name.trim() || userEmail.split('@')[0] || 'Reader').slice(0, 100);
	const oauthMarker = `${OAUTH_PREFIX}${input.googleSub}`;
	const sql = getDb();

	if (!sql) {
		const existing = [...mockUsers.values()].find((u) => u.userEmail === userEmail);
		if (existing) {
			if (existing.passwordHash !== oauthMarker) {
				throw new Error('google_email_conflict');
			}
			return {
				user: {
					userId: existing.userId,
					userName: existing.userName,
					userEmail: existing.userEmail,
					role: existing.role,
					timezone: existing.timezone,
					maxConcurrentBooks: existing.maxConcurrentBooks,
					onboarded: existing.onboarded
				},
				isNew: false
			};
		}
		const userId = await generateNextId('US', 'app_user', 'userid');
		const record: MockUserRecord = {
			userId,
			userName: fallbackName,
			userEmail,
			role: 'user',
			passwordHash: oauthMarker,
			timezone: 'Asia/Jakarta',
			maxConcurrentBooks: 3,
			onboarded: false
		};
		mockUsers.set(userId, record);
		return {
			user: {
				userId,
				userName: fallbackName,
				userEmail,
				role: 'user',
				timezone: record.timezone,
				maxConcurrentBooks: record.maxConcurrentBooks,
				onboarded: false
			},
			isNew: true
		};
	}

	const [existing] = await sql`
		SELECT
			u.userid AS "userId",
			u.username AS "userName",
			u.useremail AS "userEmail",
			u.passwordhash AS "passwordHash",
			COALESCE(u.role, 'user') AS "role",
			u.timezone,
			u.maxconcurrentbooks AS "maxConcurrentBooks",
			EXISTS (
				SELECT 1 FROM reading_challenge rc WHERE rc.userid = u.userid
			) AS "onboarded"
		FROM app_user u
		WHERE LOWER(u.useremail) = ${userEmail}
		LIMIT 1
	`;

	if (existing) {
		const storedHash = String(existing.passwordHash ?? '');
		if (storedHash.startsWith(OAUTH_PREFIX)) {
			if (storedHash !== oauthMarker) {
				throw new Error('google_sub_mismatch');
			}
		} else {
			// Prevent automatic OAuth takeover of existing password-based (especially admin) accounts
			throw new Error('google_email_conflict');
		}
		return {
			user: {
				userId: String(existing.userId).trim(),
				userName: existing.userName,
				userEmail: existing.userEmail,
				role: existing.role === 'admin' ? 'admin' : 'user',
				timezone: existing.timezone,
				maxConcurrentBooks: Number(existing.maxConcurrentBooks),
				onboarded: Boolean(existing.onboarded)
			},
			isNew: false
		};
	}

	const userId = await generateNextId('US', 'app_user', 'userid');
	await sql`
		INSERT INTO app_user (userid, username, useremail, passwordhash)
		VALUES (${userId}, ${fallbackName}, ${userEmail}, ${oauthMarker})
	`;

	return {
		user: {
			userId,
			userName: fallbackName,
			userEmail,
			role: 'user',
			timezone: 'Asia/Jakarta',
			maxConcurrentBooks: 3,
			onboarded: false
		},
		isNew: true
	};
}

export function normalizeTimezone(timezone: string | undefined | null): string {
	const clean = (timezone ?? '').trim();
	if (!clean || clean.length > 50) return 'Asia/Jakarta';
	try {
		Intl.DateTimeFormat(undefined, { timeZone: clean });
		return clean;
	} catch {
		return 'Asia/Jakarta';
	}
}

function getCurrentYearInTimezone(timezone: string): number {
	try {
		const yearStr = new Intl.DateTimeFormat('en-CA', {
			timeZone: timezone,
			year: 'numeric'
		}).format(new Date());
		const parsed = Number(yearStr);
		if (Number.isInteger(parsed) && parsed >= 2000) return parsed;
	} catch {
		// fall back to system year
	}
	return new Date().getFullYear();
}

export async function completeUserOnboarding(input: {
	userId: string;
	userName: string;
	timezone: string;
	maxConcurrentBooks: number;
	targetBooks: number;
	targetPages: number;
}): Promise<void> {
	const cleanId = input.userId.trim();
	const userName = input.userName.trim();
	const timezone = normalizeTimezone(input.timezone);
	const rawMax = Number(input.maxConcurrentBooks);
	const maxConcurrentBooks = Number.isFinite(rawMax) ? Math.max(1, Math.min(10, Math.round(rawMax))) : 3;
	const rawBooks = Number(input.targetBooks);
	const targetBooks = Number.isFinite(rawBooks) ? Math.max(1, Math.round(rawBooks)) : 12;
	const rawPages = Number(input.targetPages);
	const targetPages = Number.isFinite(rawPages) ? Math.max(100, Math.round(rawPages)) : 3600;
	const year = getCurrentYearInTimezone(timezone);

	const sql = getDb();
	if (!sql) {
		const existing = mockUsers.get(cleanId);
		if (existing) {
			existing.userName = userName;
			existing.timezone = timezone;
			existing.maxConcurrentBooks = maxConcurrentBooks;
			existing.onboarded = true;
		}
		return;
	}

	await sql.begin(async (tx) => {
		await tx`
			UPDATE app_user
			SET username = ${userName},
				timezone = ${timezone},
				maxconcurrentbooks = ${maxConcurrentBooks}
			WHERE userid = ${cleanId}
		`;

		const [maxRow] = await tx`
			SELECT COALESCE(MAX(SUBSTRING(challengeid FROM 3)::int), 0) AS max_num
			FROM reading_challenge
		`;
		const challengeId = `RC${String(Number(maxRow?.max_num ?? 0) + 1).padStart(8, '0')}`;

		await tx`
			INSERT INTO reading_challenge (challengeid, userid, challengeyear, targetbooks, targetpages)
			VALUES (${challengeId}, ${cleanId}, ${year}, ${targetBooks}, ${targetPages})
			ON CONFLICT (userid, challengeyear) DO UPDATE
			SET targetbooks = EXCLUDED.targetbooks,
				targetpages = EXCLUDED.targetpages
		`;
	});
}

export async function updateReaderSettings(input: {
	userId: string;
	userName?: string;
	timezone?: string;
	maxConcurrentBooks?: number;
	targetBooks?: number;
	targetPages?: number;
}): Promise<void> {
	const cleanId = input.userId.trim();
	const hasProfileChange =
		input.userName !== undefined ||
		input.timezone !== undefined ||
		input.maxConcurrentBooks !== undefined;
	const hasChallengeChange =
		input.targetBooks !== undefined || input.targetPages !== undefined;

	if (!hasProfileChange && !hasChallengeChange) return;

	const sql = getDb();
	if (!sql) {
		const existing = mockUsers.get(cleanId);
		if (existing) {
			if (input.userName !== undefined) existing.userName = input.userName.trim();
			if (input.timezone !== undefined) existing.timezone = normalizeTimezone(input.timezone);
			if (input.maxConcurrentBooks !== undefined && Number.isFinite(input.maxConcurrentBooks)) {
				existing.maxConcurrentBooks = Math.max(1, Math.min(10, Math.round(input.maxConcurrentBooks)));
			}
		}
		return;
	}

	await sql.begin(async (tx) => {
		const [currentUser] = await tx`
			SELECT username AS "userName", timezone, maxconcurrentbooks AS "maxConcurrentBooks"
			FROM app_user
			WHERE userid = ${cleanId}
			LIMIT 1
		`;
		if (!currentUser) return;

		const nextName =
			input.userName !== undefined ? input.userName.trim() : String(currentUser.userName);
		const nextTz =
			input.timezone !== undefined
				? normalizeTimezone(input.timezone)
				: normalizeTimezone(currentUser.timezone);
		const nextMax =
			input.maxConcurrentBooks !== undefined && Number.isFinite(input.maxConcurrentBooks)
				? Math.max(1, Math.min(10, Math.round(input.maxConcurrentBooks)))
				: Number(currentUser.maxConcurrentBooks);

		if (hasProfileChange) {
			await tx`
				UPDATE app_user
				SET username = ${nextName},
					timezone = ${nextTz},
					maxconcurrentbooks = ${nextMax}
				WHERE userid = ${cleanId}
			`;
		}

		if (hasChallengeChange) {
			const year = getCurrentYearInTimezone(nextTz);
			const [existingChallenge] = await tx`
				SELECT challengeid AS "challengeId", targetbooks AS "targetBooks", targetpages AS "targetPages"
				FROM reading_challenge
				WHERE userid = ${cleanId} AND challengeyear = ${year}
				LIMIT 1
			`;

			const nextTargetBooks =
				input.targetBooks !== undefined && Number.isFinite(input.targetBooks)
					? Math.max(1, Math.round(input.targetBooks))
					: Number(existingChallenge?.targetBooks ?? 12);
			const nextTargetPages =
				input.targetPages !== undefined && Number.isFinite(input.targetPages)
					? Math.max(100, Math.round(input.targetPages))
					: Number(existingChallenge?.targetPages ?? 3600);

			if (existingChallenge) {
				await tx`
					UPDATE reading_challenge
					SET targetbooks = ${nextTargetBooks}, targetpages = ${nextTargetPages}
					WHERE challengeid = ${existingChallenge.challengeId}
				`;
			} else {
				const [maxRow] = await tx`
					SELECT COALESCE(MAX(SUBSTRING(challengeid FROM 3)::int), 0) AS max_num
					FROM reading_challenge
				`;
				const challengeId = `RC${String(Number(maxRow?.max_num ?? 0) + 1).padStart(8, '0')}`;
				await tx`
					INSERT INTO reading_challenge (challengeid, userid, challengeyear, targetbooks, targetpages)
					VALUES (${challengeId}, ${cleanId}, ${year}, ${nextTargetBooks}, ${nextTargetPages})
				`;
			}
		}
	});
}

export async function updateAccountProfile(input: {
	userId: string;
	userName: string;
	timezone: string;
}): Promise<void> {
	const cleanId = input.userId.trim();
	const userName = input.userName.trim();
	const timezone = normalizeTimezone(input.timezone);

	const sql = getDb();
	if (!sql) {
		const existing = mockUsers.get(cleanId);
		if (existing) {
			existing.userName = userName;
			existing.timezone = timezone;
		}
		return;
	}

	await sql`
		UPDATE app_user
		SET username = ${userName},
			timezone = ${timezone}
		WHERE userid = ${cleanId}
	`;
}

export async function getUserAuthMethod(userId: string): Promise<'google' | 'email'> {
	const cleanId = userId.trim();
	const sql = getDb();
	if (!sql) {
		const existing = mockUsers.get(cleanId);
		return existing?.passwordHash.startsWith(OAUTH_PREFIX) ? 'google' : 'email';
	}

	const [row] = await sql`
		SELECT passwordhash AS "passwordHash"
		FROM app_user
		WHERE userid = ${cleanId}
		LIMIT 1
	`;
	return String(row?.passwordHash ?? '').startsWith(OAUTH_PREFIX) ? 'google' : 'email';
}

export async function changeUserPassword(input: {
	userId: string;
	currentPassword: string;
	newPassword: string;
}): Promise<{ ok: true } | { ok: false; error: string }> {
	const cleanId = input.userId.trim();
	if (input.newPassword.length < 6) {
		return { ok: false, error: 'Kata sandi baru minimal 6 karakter.' };
	}
	if (input.newPassword.length > MAX_PASSWORD_LENGTH) {
		return { ok: false, error: `Kata sandi baru maksimal ${MAX_PASSWORD_LENGTH} karakter.` };
	}

	const sql = getDb();
	if (!sql) {
		const existing = mockUsers.get(cleanId);
		if (!existing) return { ok: false, error: 'Pengguna tidak ditemukan.' };
		if (existing.passwordHash.startsWith(OAUTH_PREFIX)) {
			return { ok: false, error: 'Akun Google tidak menggunakan kata sandi lokal.' };
		}
		if (!(await verifyPassword(input.currentPassword, existing.passwordHash))) {
			return { ok: false, error: 'Kata sandi saat ini salah.' };
		}
		existing.passwordHash = await hashPassword(input.newPassword);
		return { ok: true };
	}

	const [row] = await sql`
		SELECT passwordhash AS "passwordHash"
		FROM app_user
		WHERE userid = ${cleanId}
		LIMIT 1
	`;
	if (!row) return { ok: false, error: 'Pengguna tidak ditemukan.' };
	const stored = String(row.passwordHash ?? '');
	if (stored.startsWith(OAUTH_PREFIX)) {
		return { ok: false, error: 'Akun Google tidak menggunakan kata sandi lokal.' };
	}
	if (!(await verifyPassword(input.currentPassword, stored))) {
		return { ok: false, error: 'Kata sandi saat ini salah.' };
	}

	const nextHash = await hashPassword(input.newPassword);
	await sql`
		UPDATE app_user
		SET passwordhash = ${nextHash}
		WHERE userid = ${cleanId}
	`;
	return { ok: true };
}
