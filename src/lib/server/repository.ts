import type postgres from 'postgres';
import { getDb } from '$lib/server/db';
import { AppError, isPgErrorCode } from '$lib/server/errors';
import {
	addBookToShelf as mockAddBook,
	generateReadingSchedule as mockGenerateSchedule,
	getBadges as mockGetBadges,
	getBookById as mockGetBookById,
	getBooks as mockGetBooks,
	getDailyGoal as mockGetDailyGoal,
	getReadingChallenge as mockGetReadingChallenge,
	getRecentSessions as mockGetRecentSessions,
	getScheduleDays as mockGetScheduleDays,
	getSessionsForBook as mockGetSessionsForBook,
	getUserStats as mockGetUserStats,
	getWeekDays as mockGetWeekDays,
	getWeeklyPlan as mockGetWeeklyPlan,
	logReadingSession as mockLogSession,
	updateBookStatus as mockUpdateBookStatus
} from '$lib/data/mock';
import type {
	AddBookInput,
	Badge,
	Book,
	BookStatus,
	CalendarSessionItem,
	DailyGoal,
	DropReason,
	GenerateScheduleInput,
	LogSessionInput,
	LogSessionResult,
	ReadingChallenge,
	ReadingSession,
	ScheduleDayItem,
	UpdateBookStatusInput,
	UserStats,
	WeekDayLog,
	WeeklyPlanPreview
} from '$lib/types';

type SqlClient = postgres.Sql;

const DEFAULT_USER_ID = 'US00000001';
const VALID_UI_STATUSES: ReadonlySet<BookStatus> = new Set([
	'reading',
	'completed',
	'want_to_read',
	'paused',
	'dropped'
]);
const VALID_DROP_REASONS: ReadonlySet<DropReason> = new Set([
	'too_many_books',
	'overwhelmed',
	'lost_interest',
	'other'
]);

const DAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

function mapDbStatusToUi(status: string): BookStatus {
	if (status === 'finished') return 'completed';
	if (status === 'planned') return 'want_to_read';
	if (status === 'paused' || status === 'dropped' || status === 'reading') return status;
	return 'want_to_read';
}

function mapUiStatusToDb(status: BookStatus): 'planned' | 'reading' | 'paused' | 'finished' | 'dropped' {
	if (status === 'completed') return 'finished';
	if (status === 'want_to_read') return 'planned';
	if (status === 'paused' || status === 'dropped' || status === 'reading') return status;
	return 'planned';
}

function emptyUserStats(userId: string): UserStats {
	const nowIso = new Date().toISOString();
	return {
		id: userId,
		streakDays: 0,
		longestStreak: 0,
		maxConcurrentBooks: 3,
		lastReadDate: null,
		totalXp: 0,
		currentLevel: 1,
		xpToNextLevel: 200,
		todayPagesRead: 0,
		createdAt: nowIso,
		updatedAt: nowIso
	};
}

function defaultDailyGoal(): DailyGoal {
	const nowIso = new Date().toISOString();
	return {
		id: 'default',
		targetPages: 20,
		targetMinutes: null,
		createdAt: nowIso,
		updatedAt: nowIso
	};
}

function defaultReadingChallenge(userId: string): ReadingChallenge {
	return {
		challengeId: 'default',
		userId,
		challengeYear: new Date().getFullYear(),
		targetBooks: 12,
		targetPages: 3600,
		completedBooks: 0,
		completedPages: 0
	};
}

function defaultWeeklyPlan(): WeeklyPlanPreview {
	return {
		targetPagesPerDay: 20,
		recommendedBookTitle: 'No active schedule yet',
		rationale: 'Pick a book from your shelf below to generate a weekly reading schedule.',
		projectedWeeklyPages: 0,
		activeDaysOfWeek: [1, 2, 3, 4, 5, 6, 7]
	};
}

// --- Internal Relational Helpers (transaction-compatible) ---

async function upsertPublisherTx(tx: SqlClient, publisherName: string | undefined): Promise<string> {
	const clean = (publisherName ?? '').trim().slice(0, 255) || 'Independent Press';
	const [existing] = await tx`
		SELECT publisherid FROM publisher WHERE LOWER(publishername) = ${clean.toLowerCase()} LIMIT 1
	`;
	if (existing?.publisherid) return String(existing.publisherid).trim();

	const [maxRow] = await tx`
		SELECT COALESCE(MAX(SUBSTRING(publisherid FROM 3)::int), 0) AS max_num FROM publisher
	`;
	const publisherId = `PU${String(Number(maxRow?.max_num ?? 0) + 1).padStart(8, '0')}`;
	await tx`INSERT INTO publisher (publisherid, publishername) VALUES (${publisherId}, ${clean})`;
	return publisherId;
}

async function upsertAuthorTx(tx: SqlClient, authorName: string | undefined): Promise<string | null> {
	const clean = (authorName ?? '').trim().slice(0, 100);
	if (!clean || clean === 'Unknown Author') return null;

	const [existing] = await tx`
		SELECT authorid FROM author WHERE LOWER(authorname) = ${clean.toLowerCase()} LIMIT 1
	`;
	if (existing?.authorid) return String(existing.authorid).trim();

	const [maxRow] = await tx`
		SELECT COALESCE(MAX(SUBSTRING(authorid FROM 3)::int), 0) AS max_num FROM author
	`;
	const authorId = `AU${String(Number(maxRow?.max_num ?? 0) + 1).padStart(8, '0')}`;
	await tx`INSERT INTO author (authorid, authorname) VALUES (${authorId}, ${clean})`;
	return authorId;
}

async function upsertGenreTx(tx: SqlClient, genreName: string | undefined): Promise<string | null> {
	const clean = (genreName ?? '').trim().slice(0, 100);
	if (!clean) return null;

	const [existing] = await tx`
		SELECT genreid FROM genre WHERE LOWER(genrename) = ${clean.toLowerCase()} LIMIT 1
	`;
	if (existing?.genreid) return String(existing.genreid).trim();

	const [maxRow] = await tx`
		SELECT COALESCE(MAX(SUBSTRING(genreid FROM 3)::int), 0) AS max_num FROM genre
	`;
	const genreId = `GN${String(Number(maxRow?.max_num ?? 0) + 1).padStart(8, '0')}`;
	await tx`INSERT INTO genre (genreid, genrename) VALUES (${genreId}, ${clean})`;
	return genreId;
}

/**
 * Evaluates all master achievement badges (`streak_days`, `books_finished`, `pages_read`)
 * and inserts any newly earned rows into `user_badge`.
 */
async function evaluateAndAwardBadgesTx(
	tx: SqlClient,
	userId: string
): Promise<{ id: string; title: string; description: string }[]> {
	const rows = await tx`
		WITH inserted AS (
			INSERT INTO user_badge (userid, badgeid)
			SELECT ${userId}, b.badgeid
			FROM badge b
			CROSS JOIN (
				SELECT
					COALESCE(u.longeststreak, 0) AS max_streak,
					(
						SELECT COUNT(*)::int
						FROM user_book ub
						WHERE ub.userid = u.userid AND ub.status = 'finished'
					) AS finished_books,
					COALESCE((
						SELECT SUM(pl.pagesread)::int
						FROM progress_log pl
						JOIN user_book ub ON ub.userbookid = pl.userbookid
						WHERE ub.userid = u.userid
					), 0) AS total_pages
				FROM app_user u
				WHERE u.userid = ${userId}
			) stats
			WHERE (b.criteriatype = 'streak_days' AND stats.max_streak >= b.criteriavalue)
			   OR (b.criteriatype = 'books_finished' AND stats.finished_books >= b.criteriavalue)
			   OR (b.criteriatype = 'pages_read' AND stats.total_pages >= b.criteriavalue)
			ON CONFLICT (userid, badgeid) DO NOTHING
			RETURNING badgeid
		)
		SELECT
			b.badgeid AS "id",
			b.badgename AS "title",
			b.description
		FROM inserted i
		JOIN badge b ON b.badgeid = i.badgeid
	`;

	return rows.map((r) => ({
		id: String(r.id).trim(),
		title: String(r.title),
		description: String(r.description)
	}));
}

// --- Server Reads ---

/**
 * Fetches all books on the user's shelf by joining `user_book`, `book`, `publisher`, `book_author`, `author`, `book_genre`, `genre`.
 * Uses `mock.ts` only when `DATABASE_URL` is not configured.
 */
export async function fetchBooks(userId = DEFAULT_USER_ID): Promise<Book[]> {
	const sql = getDb();
	if (!sql) return mockGetBooks();

	try {
		const rows = await sql`
			SELECT
				b.bookid AS "bookId",
				ub.userbookid AS "userBookId",
				b.title,
				p.publishername AS "publisher",
				b.isbn13,
				b.pagecount AS "totalPages",
				ub.currentpage AS "currentPage",
				ub.status,
				ub.dropreason AS "dropReason",
				ub.addedat AS "addedAt",
				COALESCE(
					(SELECT string_agg(a.authorname, ', ')
					 FROM book_author ba
					 JOIN author a ON a.authorid = ba.authorid
					 WHERE ba.bookid = b.bookid),
					'Unknown Author'
				) AS "author",
				COALESCE(
					(SELECT g.genrename
					 FROM book_genre bg
					 JOIN genre g ON g.genreid = bg.genreid
					 WHERE bg.bookid = b.bookid
					 LIMIT 1),
					'General'
				) AS "genre"
			FROM user_book ub
			JOIN book b ON b.bookid = ub.bookid
			LEFT JOIN publisher p ON p.publisherid = b.publisherid
			WHERE ub.userid = ${userId}
			ORDER BY ub.addedat DESC
		`;

		return rows.map((r) => ({
			id: String(r.bookId).trim(),
			userBookId: String(r.userBookId).trim(),
			title: r.title,
			author: r.author,
			publisher: r.publisher ?? undefined,
			isbn13: r.isbn13 ? String(r.isbn13).trim() : undefined,
			totalPages: Number(r.totalPages),
			currentPage: Number(r.currentPage),
			status: mapDbStatusToUi(r.status),
			dropReason: (r.dropReason as DropReason) ?? null,
			genre: r.genre,
			coverColor: '#0f766e',
			createdAt: new Date(r.addedAt).toISOString(),
			updatedAt: new Date(r.addedAt).toISOString()
		}));
	} catch (err) {
		console.error('[kutubuku/db] Failed to fetch books:', err);
		return [];
	}
}

export async function fetchBookById(bookId: string, userId = DEFAULT_USER_ID): Promise<Book | undefined> {
	const books = await fetchBooks(userId);
	const cleanId = bookId.trim();
	const activeMatch = books.find(
		(b) =>
			(b.id === cleanId || b.userBookId === cleanId) &&
			(b.status === 'reading' || b.status === 'want_to_read' || b.status === 'paused')
	);
	if (activeMatch) return activeMatch;
	return (
		books.find((b) => b.id === cleanId || b.userBookId === cleanId) ??
		(getDb() ? undefined : mockGetBookById(cleanId))
	);
}

export async function fetchUserStats(userId = DEFAULT_USER_ID): Promise<UserStats> {
	const sql = getDb();
	if (!sql) return mockGetUserStats();

	try {
		const [user] = await sql`
			SELECT
				u.userid AS "userId",
				u.username AS "userName",
				CASE
					WHEN u.lastactivitydate >= (NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date - 1
						THEN u.currentstreak
					ELSE 0
				END AS "currentStreak",
				u.longeststreak AS "longestStreak",
				u.maxconcurrentbooks AS "maxConcurrentBooks",
				u.lastactivitydate AS "lastActivityDate",
				u.registerdate AS "registerDate",
				COALESCE((
					SELECT SUM(pl.pagesread)
					FROM progress_log pl
					JOIN user_book ub ON ub.userbookid = pl.userbookid
					WHERE ub.userid = u.userid
					  AND pl.logdate = (NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date
				), 0) AS "todayPagesRead",
				COALESCE((
					SELECT SUM(pl.pagesread * 1 + 10)
					FROM progress_log pl
					JOIN user_book ub ON ub.userbookid = pl.userbookid
					WHERE ub.userid = u.userid
				), 0) AS "totalXp"
			FROM app_user u
			WHERE u.userid = ${userId}
			LIMIT 1
		`;

		if (!user) return emptyUserStats(userId);

		const totalXp = Number(user.totalXp) || 0;
		const currentLevel = Math.floor(totalXp / 200) + 1;

		return {
			id: String(user.userId).trim(),
			userName: user.userName,
			streakDays: Number(user.currentStreak),
			longestStreak: Number(user.longestStreak),
			maxConcurrentBooks: Number(user.maxConcurrentBooks),
			lastReadDate: user.lastActivityDate
				? new Date(user.lastActivityDate).toISOString().split('T')[0]
				: null,
			totalXp,
			currentLevel,
			xpToNextLevel: currentLevel * 200,
			todayPagesRead: Number(user.todayPagesRead),
			createdAt: new Date(user.registerDate).toISOString(),
			updatedAt: new Date().toISOString()
		};
	} catch (err) {
		console.error('[kutubuku/db] Failed to fetch userStats:', err);
		return emptyUserStats(userId);
	}
}

export async function fetchDailyGoal(userId = DEFAULT_USER_ID): Promise<DailyGoal> {
	const sql = getDb();
	if (!sql) return mockGetDailyGoal();

	try {
		const [sched] = await sql`
			SELECT rs.scheduleid AS "id", rs.pagesperdaytarget AS "targetPages", rs.createdat AS "createdAt"
			FROM reading_schedule rs
			JOIN user_book ub ON ub.userbookid = rs.userbookid
			WHERE ub.userid = ${userId}
			  AND rs.status = 'active'
			  AND ub.status IN ('reading', 'planned', 'paused')
			ORDER BY rs.createdat DESC
			LIMIT 1
		`;
		if (!sched) return defaultDailyGoal();
		return {
			id: String(sched.id).trim(),
			targetPages: Number(sched.targetPages),
			targetMinutes: null,
			createdAt: new Date(sched.createdAt).toISOString(),
			updatedAt: new Date(sched.createdAt).toISOString()
		};
	} catch (err) {
		console.error('[kutubuku/db] Failed to fetch dailyGoal:', err);
		return defaultDailyGoal();
	}
}

export async function fetchReadingChallenge(userId = DEFAULT_USER_ID): Promise<ReadingChallenge> {
	const sql = getDb();
	if (!sql) return mockGetReadingChallenge();

	try {
		const [row] = await sql`
			SELECT
				rc.challengeid AS "challengeId",
				rc.userid AS "userId",
				rc.challengeyear AS "challengeYear",
				COALESCE(rc.targetbooks, 12) AS "targetBooks",
				COALESCE(rc.targetpages, 3600) AS "targetPages",
				(
					SELECT COUNT(*)::int
					FROM user_book ub
					WHERE ub.userid = rc.userid
					  AND ub.status = 'finished'
					  AND EXTRACT(YEAR FROM COALESCE(ub.enddate, ub.startdate, ub.addedat::date)) = rc.challengeyear
				) AS "completedBooks",
				COALESCE((
					SELECT SUM(pl.pagesread)::int
					FROM progress_log pl
					JOIN user_book ub ON ub.userbookid = pl.userbookid
					WHERE ub.userid = rc.userid
					  AND EXTRACT(YEAR FROM pl.logdate) = rc.challengeyear
				), 0) AS "completedPages"
			FROM reading_challenge rc
			WHERE rc.userid = ${userId}
			ORDER BY rc.challengeyear DESC
			LIMIT 1
		`;
		if (!row) return defaultReadingChallenge(userId);
		return {
			challengeId: String(row.challengeId).trim(),
			userId: String(row.userId).trim(),
			challengeYear: Number(row.challengeYear),
			targetBooks: Number(row.targetBooks),
			targetPages: Number(row.targetPages),
			completedBooks: Number(row.completedBooks),
			completedPages: Number(row.completedPages)
		};
	} catch (err) {
		console.error('[kutubuku/db] Failed to fetch readingChallenge:', err);
		return defaultReadingChallenge(userId);
	}
}

export async function fetchBadges(userId = DEFAULT_USER_ID): Promise<Badge[]> {
	const sql = getDb();
	if (!sql) return mockGetBadges();

	try {
		const rows = await sql`
			SELECT
				b.badgeid AS "id",
				b.badgename AS "title",
				b.description,
				b.iconurl AS "icon",
				b.criteriatype AS "criteriaType",
				b.criteriavalue AS "criteriaValue",
				ub.awardedat AS "unlockedAt"
			FROM badge b
			LEFT JOIN user_badge ub ON ub.badgeid = b.badgeid AND ub.userid = ${userId}
			ORDER BY b.badgeid ASC
		`;
		return rows.map((r) => ({
			id: String(r.id).trim(),
			title: r.title,
			description: r.description,
			icon: (['flame', 'book', 'pages', 'target', 'star'].includes(r.icon) ? r.icon : 'star') as Badge['icon'],
			criteriaType: r.criteriaType,
			criteriaValue: Number(r.criteriaValue),
			isUnlocked: Boolean(r.unlockedAt),
			unlockedAt: r.unlockedAt ? new Date(r.unlockedAt).toISOString().split('T')[0] : undefined
		}));
	} catch (err) {
		console.error('[kutubuku/db] Failed to fetch badges:', err);
		return [];
	}
}

export async function fetchSessionsForBook(bookId: string, userId = DEFAULT_USER_ID): Promise<ReadingSession[]> {
	const sql = getDb();
	if (!sql) return mockGetSessionsForBook(bookId);

	try {
		const cleanId = bookId.trim();
		const rows = await sql`
			SELECT
				pl.progresslogid AS "id",
				ub.bookid AS "bookId",
				pl.startpage AS "startPage",
				pl.pagesread AS "pagesRead",
				pl.currentpage AS "currentPage",
				pl.minutesread AS "minutesRead",
				pl.note AS "notes",
				pl.logdate AS "loggedAt",
				pl.createdat AS "createdAt"
			FROM progress_log pl
			JOIN user_book ub ON ub.userbookid = pl.userbookid
			WHERE ub.userid = ${userId} AND (ub.bookid = ${cleanId} OR ub.userbookid = ${cleanId})
			ORDER BY pl.logdate DESC, pl.createdat DESC
		`;
		return rows.map((r) => ({
			id: String(r.id).trim(),
			bookId: String(r.bookId).trim(),
			startPage: Number(r.startPage),
			pagesRead: Number(r.pagesRead),
			currentPage: Number(r.currentPage),
			minutesRead: r.minutesRead ? Number(r.minutesRead) : null,
			notes: r.notes,
			xpEarned: 10 + Number(r.pagesRead),
			loggedAt: new Date(r.loggedAt).toISOString().split('T')[0],
			createdAt: new Date(r.createdAt).toISOString()
		}));
	} catch (err) {
		console.error('[kutubuku/db] Failed to fetch book sessions:', err);
		return [];
	}
}

export async function fetchRecentSessions(limit = 5, userId = DEFAULT_USER_ID): Promise<ReadingSession[]> {
	const sql = getDb();
	if (!sql) return mockGetRecentSessions(limit);

	try {
		const rows = await sql`
			SELECT
				pl.progresslogid AS "id",
				ub.bookid AS "bookId",
				pl.startpage AS "startPage",
				pl.pagesread AS "pagesRead",
				pl.currentpage AS "currentPage",
				pl.minutesread AS "minutesRead",
				pl.note AS "notes",
				pl.logdate AS "loggedAt",
				pl.createdat AS "createdAt"
			FROM progress_log pl
			JOIN user_book ub ON ub.userbookid = pl.userbookid
			WHERE ub.userid = ${userId}
			ORDER BY pl.logdate DESC, pl.createdat DESC
			LIMIT ${limit}
		`;
		return rows.map((r) => ({
			id: String(r.id).trim(),
			bookId: String(r.bookId).trim(),
			startPage: Number(r.startPage),
			pagesRead: Number(r.pagesRead),
			currentPage: Number(r.currentPage),
			minutesRead: r.minutesRead ? Number(r.minutesRead) : null,
			notes: r.notes,
			xpEarned: 10 + Number(r.pagesRead),
			loggedAt: new Date(r.loggedAt).toISOString().split('T')[0],
			createdAt: new Date(r.createdAt).toISOString()
		}));
	} catch (err) {
		console.error('[kutubuku/db] Failed to fetch recent sessions:', err);
		return [];
	}
}

export interface ReadingPrediction {
	remainingPages: number;
	avgPagesPerDay: number | null;
	pagesPerHour: number | null;
	remainingMinutes: number | null;
	estimatedDays: number | null;
	predictedFinishDate: string | null;
}

/**
 * Computes 14-day moving average reading prediction inline in the user's timezone
 * without requiring a custom stored PostgreSQL function in Supabase.
 */
export async function fetchReadingPrediction(
	userBookId: string,
	userId = DEFAULT_USER_ID
): Promise<ReadingPrediction | null> {
	const sql = getDb();
	if (!sql) return null;

	const cleanUserBookId = userBookId.trim();
	try {
		const [row] = await sql`
			WITH today_ref AS (
				SELECT (NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date AS today
				FROM app_user u
				WHERE u.userid = ${userId}
				LIMIT 1
			),
			book_data AS (
				SELECT
					ub.userbookid,
					ub.status,
					GREATEST(b.pagecount - ub.currentpage, 0)::int AS remaining
				FROM user_book ub
				JOIN book b ON ub.bookid = b.bookid
				WHERE ub.userbookid = ${cleanUserBookId}
				  AND ub.userid = ${userId}
				LIMIT 1
			),
			first_reading AS (
				SELECT MIN(pl.logdate) AS first_date
				FROM progress_log pl
				CROSS JOIN today_ref tr
				WHERE pl.userbookid = ${cleanUserBookId}
				  AND pl.logdate <= tr.today
			),
			reading_period AS (
				SELECT
					GREATEST(fr.first_date, tr.today - 13) AS period_start,
					CASE
						WHEN fr.first_date IS NULL THEN 0
						ELSE LEAST(14, tr.today - fr.first_date + 1)
					END AS observation_days,
					tr.today
				FROM first_reading fr
				CROSS JOIN today_ref tr
			),
			reading_stats AS (
				SELECT
					COALESCE(SUM(pl.pagesread), 0) AS pages_read,
					SUM(pl.pagesread) FILTER (WHERE pl.minutesread > 0) AS timed_pages,
					SUM(pl.minutesread) FILTER (WHERE pl.minutesread > 0) AS total_minutes,
					rp.observation_days,
					rp.today
				FROM reading_period rp
				LEFT JOIN progress_log pl
					ON pl.userbookid = ${cleanUserBookId}
					AND pl.logdate BETWEEN rp.period_start AND rp.today
				GROUP BY rp.observation_days, rp.today
			),
			prediction AS (
				SELECT
					bd.remaining,
					bd.status,
					rs.today,
					rs.pages_read::numeric / NULLIF(rs.observation_days, 0) AS daily_pace,
					rs.timed_pages::numeric / NULLIF(rs.total_minutes, 0) AS speed_per_minute
				FROM book_data bd
				CROSS JOIN reading_stats rs
			)
			SELECT
				remaining AS remaining_pages,
				ROUND(daily_pace, 2) AS avg_pages_per_day,
				ROUND(speed_per_minute * 60, 2) AS pages_per_hour,
				CASE
					WHEN remaining = 0 THEN 0
					WHEN speed_per_minute > 0 THEN CEIL(remaining / speed_per_minute)::int
					ELSE NULL
				END AS remaining_minutes,
				CASE
					WHEN remaining = 0 THEN 0
					WHEN daily_pace > 0 AND status = 'reading' THEN CEIL(remaining / daily_pace)::int
					ELSE NULL
				END AS estimated_days,
				TO_CHAR(
					CASE
						WHEN remaining > 0 AND daily_pace > 0 AND status = 'reading'
							THEN today + CEIL(remaining / daily_pace)::int
						ELSE NULL
					END,
					'YYYY-MM-DD'
				) AS predicted_finish_date
			FROM prediction
		`;

		if (!row) return null;

		return {
			remainingPages: Number(row.remaining_pages),
			avgPagesPerDay: row.avg_pages_per_day === null ? null : Number(row.avg_pages_per_day),
			pagesPerHour: row.pages_per_hour === null ? null : Number(row.pages_per_hour),
			remainingMinutes: row.remaining_minutes === null ? null : Number(row.remaining_minutes),
			estimatedDays: row.estimated_days === null ? null : Number(row.estimated_days),
			predictedFinishDate: row.predicted_finish_date as string | null
		};
	} catch (err) {
		console.error('[kutubuku/db] Failed to compute reading prediction:', err);
		return null;
	}
}

async function mapScheduleRowToWeeklyPlan(
	sql: NonNullable<ReturnType<typeof getDb>>,
	sched: Record<string, unknown>,
	userId: string
): Promise<WeeklyPlanPreview> {
	const scheduleId = String(sched.scheduleId).trim();
	const userBookId = String(sched.userBookId).trim();
	const [dayRows, pred] = await Promise.all([
		sql`
			SELECT dayofweek AS "dayOfWeek"
			FROM schedule_reading_day
			WHERE scheduleid = ${scheduleId}
			ORDER BY dayofweek ASC
		`,
		fetchReadingPrediction(userBookId, userId)
	]);

	const activeDays =
		dayRows.length > 0 ? dayRows.map((d) => Number(d.dayOfWeek)) : [1, 2, 3, 4, 5, 6, 7];
	const targetPagesPerDay = Number(sched.targetPagesPerDay);
	const remainingPages = pred?.remainingPages ?? Number(sched.remainingPages);
	const remainingReadingDays = Number(sched.remainingReadingDays);
	const bookTitle = String(sched.bookTitle ?? '');

	return {
		scheduleId,
		bookId: String(sched.bookId).trim(),
		targetPagesPerDay,
		estimatedPagesPerDay: pred?.avgPagesPerDay ?? undefined,
		targetFinishDate: (sched.targetFinishDate as string | null) ?? undefined,
		predictedFinishDate: pred?.predictedFinishDate ?? undefined,
		historyDays: Number(sched.historyDays ?? 0),
		remainingPages,
		remainingReadingDays,
		requiredPagesPerReadingDay:
			remainingReadingDays > 0 ? Math.ceil(remainingPages / remainingReadingDays) : undefined,
		recommendedBookTitle: bookTitle,
		rationale: `Reading ${targetPagesPerDay} pages across ${activeDays.length} day${activeDays.length === 1 ? '' : 's'}/week for "${bookTitle}".`,
		projectedWeeklyPages: targetPagesPerDay * activeDays.length,
		activeDaysOfWeek: activeDays
	};
}

export async function fetchActiveSchedules(userId = DEFAULT_USER_ID): Promise<WeeklyPlanPreview[]> {
	const sql = getDb();
	if (!sql) {
		const mock = mockGetWeeklyPlan();
		return mock.scheduleId ? [mock] : [];
	}

	try {
		const rows = await sql`
			SELECT
				rs.scheduleid AS "scheduleId",
				ub.userbookid AS "userBookId",
				b.bookid AS "bookId",
				b.title AS "bookTitle",
				rs.pagesperdaytarget AS "targetPagesPerDay",
				GREATEST(b.pagecount - ub.currentpage, 0)::int AS "remainingPages",
				(
					SELECT COUNT(*)::int
					FROM generate_series(
						GREATEST(
							(NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date + 1,
							rs.startdate
						)::timestamp,
						rs.targetfinishdate::timestamp,
						INTERVAL '1 day'
					) AS d(read_date)
					WHERE EXISTS (
						SELECT 1
						FROM schedule_reading_day srd
						WHERE srd.scheduleid = rs.scheduleid
						  AND srd.dayofweek = EXTRACT(ISODOW FROM d.read_date)
					)
					OR NOT EXISTS (
						SELECT 1
						FROM schedule_reading_day srd
						WHERE srd.scheduleid = rs.scheduleid
					)
				) AS "remainingReadingDays",
				(
					SELECT COUNT(DISTINCT pl.logdate)::int
					FROM progress_log pl
					WHERE pl.userbookid = ub.userbookid
					  AND pl.logdate BETWEEN
						(NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date - 13
						AND (NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date
				) AS "historyDays",
				TO_CHAR(rs.targetfinishdate, 'YYYY-MM-DD') AS "targetFinishDate"
			FROM reading_schedule rs
			JOIN user_book ub ON ub.userbookid = rs.userbookid
			JOIN app_user u ON u.userid = ub.userid
			JOIN book b ON b.bookid = ub.bookid
			WHERE ub.userid = ${userId}
			  AND rs.status = 'active'
			  AND ub.status IN ('reading', 'planned', 'paused')
			ORDER BY rs.createdat DESC
			LIMIT 10
		`;

		return await Promise.all(rows.map((row) => mapScheduleRowToWeeklyPlan(sql, row, userId)));
	} catch (err) {
		console.error('[kutubuku/db] Failed to fetch active schedules:', err);
		return [];
	}
}

export async function fetchBookSchedulePlan(
	userBookId: string,
	userId = DEFAULT_USER_ID
): Promise<WeeklyPlanPreview | null> {
	const sql = getDb();
	if (!sql) return null;

	const cleanUserBookId = userBookId.trim();
	try {
		const [sched] = await sql`
			SELECT
				rs.scheduleid AS "scheduleId",
				ub.userbookid AS "userBookId",
				b.bookid AS "bookId",
				b.title AS "bookTitle",
				rs.pagesperdaytarget AS "targetPagesPerDay",
				GREATEST(b.pagecount - ub.currentpage, 0)::int AS "remainingPages",
				(
					SELECT COUNT(*)::int
					FROM generate_series(
						GREATEST(
							(NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date + 1,
							rs.startdate
						)::timestamp,
						rs.targetfinishdate::timestamp,
						INTERVAL '1 day'
					) AS d(read_date)
					WHERE EXISTS (
						SELECT 1
						FROM schedule_reading_day srd
						WHERE srd.scheduleid = rs.scheduleid
						  AND srd.dayofweek = EXTRACT(ISODOW FROM d.read_date)
					)
					OR NOT EXISTS (
						SELECT 1
						FROM schedule_reading_day srd
						WHERE srd.scheduleid = rs.scheduleid
					)
				) AS "remainingReadingDays",
				(
					SELECT COUNT(DISTINCT pl.logdate)::int
					FROM progress_log pl
					WHERE pl.userbookid = ub.userbookid
					  AND pl.logdate BETWEEN
						(NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date - 13
						AND (NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date
				) AS "historyDays",
				TO_CHAR(rs.targetfinishdate, 'YYYY-MM-DD') AS "targetFinishDate"
			FROM reading_schedule rs
			JOIN user_book ub ON ub.userbookid = rs.userbookid
			JOIN app_user u ON u.userid = ub.userid
			JOIN book b ON b.bookid = ub.bookid
			WHERE ub.userid = ${userId}
			  AND ub.userbookid = ${cleanUserBookId}
			  AND rs.status = 'active'
			ORDER BY rs.createdat DESC
			LIMIT 1
		`;

		if (!sched) return null;
		return await mapScheduleRowToWeeklyPlan(sql, sched, userId);
	} catch (err) {
		console.error('[kutubuku/db] Failed to fetch book schedule plan:', err);
		return null;
	}
}

export async function fetchWeeklyPlan(userId = DEFAULT_USER_ID): Promise<WeeklyPlanPreview> {
	const schedules = await fetchActiveSchedules(userId);
	return schedules[0] ?? defaultWeeklyPlan();
}

export async function fetchScheduleDays(userId = DEFAULT_USER_ID): Promise<ScheduleDayItem[]> {
	const sql = getDb();
	if (!sql) return mockGetScheduleDays();

	try {
		// Mark overdue pending schedule days as missed in the user's local timezone
		await sql`
			UPDATE schedule_day sd
			SET status = 'missed'
			FROM reading_schedule rs
			JOIN user_book ub ON ub.userbookid = rs.userbookid
			JOIN app_user u ON u.userid = ub.userid
			WHERE sd.scheduleid = rs.scheduleid
			  AND ub.userid = ${userId}
			  AND rs.status = 'active'
			  AND sd.status = 'pending'
			  AND sd.scheduleddate < (NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date
		`;

		// Fetch scheduled days across all active book schedules in a calendar window (-60d .. +90d)
		const rows = await sql`
			WITH today_ref AS (
				SELECT COALESCE(
					(
						SELECT (NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date
						FROM app_user u
						WHERE u.userid = ${userId}
						LIMIT 1
					),
					(NOW() AT TIME ZONE 'Asia/Jakarta')::date
				) AS user_today
			)
			SELECT
				sd.scheduledayid AS "scheduleDayId",
				sd.scheduleid AS "scheduleId",
				b.bookid AS "bookId",
				TO_CHAR(sd.scheduleddate, 'YYYY-MM-DD') AS "scheduledDate",
				EXTRACT(DOW FROM sd.scheduleddate)::int AS "dow",
				b.title AS "bookTitle",
				sd.targetpages AS "targetPages",
				sd.status
			FROM schedule_day sd
			JOIN reading_schedule rs ON rs.scheduleid = sd.scheduleid
			JOIN user_book ub ON ub.userbookid = rs.userbookid
			JOIN book b ON b.bookid = ub.bookid
			CROSS JOIN today_ref tr
			WHERE ub.userid = ${userId}
			  AND rs.status = 'active'
			  AND ub.status IN ('reading', 'planned', 'paused')
			  AND sd.scheduleddate BETWEEN tr.user_today - 60 AND tr.user_today + 120
			ORDER BY sd.scheduleddate ASC, b.title ASC
			LIMIT 400
		`;

		return rows.map((r) => ({
			scheduleDayId: String(r.scheduleDayId).trim(),
			scheduleId: String(r.scheduleId).trim(),
			bookId: String(r.bookId).trim(),
			scheduledDate: r.scheduledDate,
			dayName: DAY_NAMES[Number(r.dow)] ?? 'Day',
			bookTitle: r.bookTitle,
			targetPages: Number(r.targetPages),
			status: r.status as ScheduleDayItem['status']
		}));
	} catch (err) {
		console.error('[kutubuku/db] Failed to fetch schedule days:', err);
		return [];
	}
}

export async function fetchCalendarSessions(userId = DEFAULT_USER_ID): Promise<CalendarSessionItem[]> {
	const sql = getDb();
	if (!sql) return [];

	try {
		const rows = await sql`
			WITH today_ref AS (
				SELECT COALESCE(
					(
						SELECT (NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date
						FROM app_user u
						WHERE u.userid = ${userId}
						LIMIT 1
					),
					(NOW() AT TIME ZONE 'Asia/Jakarta')::date
				) AS user_today
			)
			SELECT
				pl.progresslogid AS "id",
				ub.bookid AS "bookId",
				b.title AS "bookTitle",
				pl.startpage AS "startPage",
				pl.pagesread AS "pagesRead",
				pl.currentpage AS "currentPage",
				pl.minutesread AS "minutesRead",
				pl.note AS "notes",
				TO_CHAR(pl.logdate, 'YYYY-MM-DD') AS "loggedAt"
			FROM progress_log pl
			JOIN user_book ub ON ub.userbookid = pl.userbookid
			JOIN book b ON b.bookid = ub.bookid
			CROSS JOIN today_ref tr
			WHERE ub.userid = ${userId}
			  AND pl.logdate >= tr.user_today - 60
			ORDER BY pl.logdate DESC, pl.createdat DESC
			LIMIT 150
		`;

		return rows.map((r) => ({
			id: String(r.id).trim(),
			bookId: String(r.bookId).trim(),
			bookTitle: String(r.bookTitle),
			startPage: Number(r.startPage),
			pagesRead: Number(r.pagesRead),
			currentPage: Number(r.currentPage),
			minutesRead: r.minutesRead ? Number(r.minutesRead) : null,
			notes: r.notes ?? null,
			xpEarned: 10 + Number(r.pagesRead),
			loggedAt: String(r.loggedAt)
		}));
	} catch (err) {
		console.error('[kutubuku/db] Failed to fetch calendar sessions:', err);
		return [];
	}
}

export async function fetchWeekDays(userId = DEFAULT_USER_ID): Promise<WeekDayLog[]> {
	const sql = getDb();
	if (!sql) return mockGetWeekDays();

	try {
		const rows = await sql`
			WITH today_ref AS (
				SELECT COALESCE(
					(
						SELECT (NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date
						FROM app_user u
						WHERE u.userid = ${userId}
						LIMIT 1
					),
					(NOW() AT TIME ZONE 'Asia/Jakarta')::date
				) AS today
			)
			SELECT
				TO_CHAR(d::date, 'YYYY-MM-DD') AS "date",
				EXTRACT(DOW FROM d::date)::int AS "dow",
				COALESCE(SUM(pl.pagesread), 0)::int AS "pagesRead"
			FROM today_ref tr
			CROSS JOIN LATERAL generate_series(tr.today - INTERVAL '6 days', tr.today, '1 day') AS d
			LEFT JOIN progress_log pl
				ON pl.logdate = d::date
				AND pl.userbookid IN (SELECT userbookid FROM user_book WHERE userid = ${userId})
			GROUP BY d::date
			ORDER BY d::date ASC
		`;

		return rows.map((r, i) => {
			const dow = Number(r.dow);
			const pagesRead = Number(r.pagesRead);
			return {
				date: r.date,
				dayLabel: DAY_LABELS[dow] ?? 'D',
				dayName: DAY_NAMES[dow] ?? 'Day',
				pagesRead,
				hasLogged: pagesRead > 0,
				isToday: i === rows.length - 1
			};
		});
	} catch (err) {
		console.error('[kutubuku/db] Failed to fetch week days:', err);
		return [];
	}
}

// --- Server Mutations ---

export async function createBookOnShelf(
	input: AddBookInput,
	userId = DEFAULT_USER_ID
): Promise<Book> {
	const title = String(input.title ?? '').trim().slice(0, 255);
	if (!title) {
		throw new AppError('Judul buku wajib diisi.');
	}

	const rawPages = Number(input.totalPages);
	if (!Number.isFinite(rawPages) || rawPages < 1) {
		throw new AppError('Total halaman minimal 1.');
	}
	const totalPages = Math.min(50_000, Math.round(rawPages));

	const cleanIsbn = input.isbn13 ? String(input.isbn13).replace(/\D/g, '') : '';
	if (cleanIsbn.length > 0 && cleanIsbn.length !== 13) {
		throw new AppError('ISBN-13 harus tepat 13 digit (atau kosongkan).');
	}

	const requestedStatus: BookStatus = VALID_UI_STATUSES.has(input.status)
		? input.status
		: 'want_to_read';
	const authorName = String(input.author ?? '').trim().slice(0, 100) || 'Unknown Author';
	const publisherName = String(input.publisher ?? '').trim().slice(0, 255) || 'Independent Press';
	const genreName = String(input.genre ?? '').trim().slice(0, 100) || 'General';

	const sql = getDb();
	if (!sql) {
		return mockAddBook({
			...input,
			title,
			author: authorName,
			publisher: publisherName,
			genre: genreName,
			totalPages,
			isbn13: cleanIsbn || undefined,
			status: requestedStatus
		});
	}

	try {
		return await sql.begin(async (rawTx) => {
			const tx = rawTx as unknown as SqlClient;

			const [userCtx] = await tx`
				SELECT
					u.maxconcurrentbooks AS "maxConcurrentBooks",
					TO_CHAR((NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date, 'YYYY-MM-DD') AS "todayStr",
					(
						SELECT COUNT(*)::int
						FROM user_book ub
						WHERE ub.userid = u.userid AND ub.status = 'reading'
					) AS "activeReadingCount"
				FROM app_user u
				WHERE u.userid = ${userId}
				LIMIT 1
			`;

			const maxConcurrent = Number(userCtx?.maxConcurrentBooks ?? 3);
			const activeReadingCount = Number(userCtx?.activeReadingCount ?? 0);
			const todayStr = String(userCtx?.todayStr ?? new Date().toISOString().split('T')[0]);

			let effectiveUiStatus: BookStatus = requestedStatus;
			if (effectiveUiStatus === 'reading' && activeReadingCount >= maxConcurrent) {
				effectiveUiStatus = 'want_to_read';
			}
			const dbStatus = mapUiStatusToDb(effectiveUiStatus);

			const publisherId = await upsertPublisherTx(tx, publisherName);
			const authorId = await upsertAuthorTx(tx, authorName);
			const genreId = await upsertGenreTx(tx, genreName);

			const [bookMax] = await tx`
				SELECT COALESCE(MAX(SUBSTRING(bookid FROM 3)::int), 0) AS max_num FROM book
			`;
			const bookId = `BK${String(Number(bookMax?.max_num ?? 0) + 1).padStart(8, '0')}`;

			const [ubMax] = await tx`
				SELECT COALESCE(MAX(SUBSTRING(userbookid FROM 3)::int), 0) AS max_num FROM user_book
			`;
			const userBookId = `UB${String(Number(ubMax?.max_num ?? 0) + 1).padStart(8, '0')}`;

			await tx`
				INSERT INTO book (bookid, publisherid, title, isbn13, pagecount, verificationstatus)
				VALUES (${bookId}, ${publisherId}, ${title}, ${cleanIsbn || null}, ${totalPages}, 'pending')
			`;

			if (authorId) {
				await tx`
					INSERT INTO book_author (bookid, authorid)
					VALUES (${bookId}, ${authorId})
					ON CONFLICT DO NOTHING
				`;
			}

			if (genreId) {
				await tx`
					INSERT INTO book_genre (bookid, genreid)
					VALUES (${bookId}, ${genreId})
					ON CONFLICT DO NOTHING
				`;
			}

			const initialPage = dbStatus === 'finished' ? totalPages : 0;
			const startDate = dbStatus === 'reading' || dbStatus === 'finished' ? todayStr : null;
			const endDate = dbStatus === 'finished' ? todayStr : null;
			const dropReason = dbStatus === 'dropped' ? 'other' : null;

			const [inserted] = await tx`
				INSERT INTO user_book (userbookid, userid, bookid, status, currentpage, startdate, enddate, dropreason)
				VALUES (${userBookId}, ${userId}, ${bookId}, ${dbStatus}, ${initialPage}, ${startDate}, ${endDate}, ${dropReason})
				RETURNING addedat AS "addedAt"
			`;

			if (dbStatus === 'finished') {
				await evaluateAndAwardBadgesTx(tx, userId);
			}

			const isoNow = inserted?.addedAt
				? new Date(inserted.addedAt).toISOString()
				: new Date().toISOString();

			return {
				id: bookId,
				userBookId,
				title,
				author: authorName,
				publisher: publisherName,
				isbn13: cleanIsbn || undefined,
				totalPages,
				currentPage: initialPage,
				status: effectiveUiStatus,
				dropReason: dropReason as DropReason | null,
				genre: genreName,
				coverColor: '#0f766e',
				createdAt: isoNow,
				updatedAt: isoNow
			};
		});
	} catch (err) {
		if (isPgErrorCode(err, '23505')) {
			throw new AppError('Buku dengan ISBN-13 ini sudah ada di katalog.', 409);
		}
		throw err;
	}
}

export async function changeBookShelfStatus(
	input: UpdateBookStatusInput,
	userId = DEFAULT_USER_ID
): Promise<Book> {
	const sql = getDb();
	if (!sql) return mockUpdateBookStatus(input);

	if (!VALID_UI_STATUSES.has(input.status)) {
		throw new AppError('Status rak tidak valid.');
	}

	const dbStatus = mapUiStatusToDb(input.status);
	const dropReason: DropReason | null =
		dbStatus === 'dropped'
			? input.dropReason && VALID_DROP_REASONS.has(input.dropReason)
				? input.dropReason
				: 'other'
			: null;

	const cleanTargetId = String(input.bookId ?? '').trim();
	if (!cleanTargetId) {
		throw new AppError('ID buku wajib diisi.');
	}

	try {
		return await sql.begin(async (rawTx) => {
			const tx = rawTx as unknown as SqlClient;

			const [row] = await tx`
				SELECT
					ub.userbookid AS "userBookId",
					ub.bookid AS "bookId",
					ub.status AS "oldStatus",
					ub.currentpage AS "currentPage",
					ub.addedat AS "addedAt",
					b.title,
					b.isbn13,
					b.pagecount AS "totalPages",
					p.publishername AS "publisher",
					u.maxconcurrentbooks AS "maxConcurrentBooks",
					TO_CHAR((NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date, 'YYYY-MM-DD') AS "todayStr",
					COALESCE(
						(SELECT string_agg(a.authorname, ', ')
						 FROM book_author ba
						 JOIN author a ON a.authorid = ba.authorid
						 WHERE ba.bookid = b.bookid),
						'Unknown Author'
					) AS "author",
					COALESCE(
						(SELECT g.genrename
						 FROM book_genre bg
						 JOIN genre g ON g.genreid = bg.genreid
						 WHERE bg.bookid = b.bookid
						 LIMIT 1),
						'General'
					) AS "genre"
				FROM user_book ub
				JOIN book b ON b.bookid = ub.bookid
				JOIN app_user u ON u.userid = ub.userid
				LEFT JOIN publisher p ON p.publisherid = b.publisherid
				WHERE ub.userid = ${userId}
				  AND (ub.bookid = ${cleanTargetId} OR ub.userbookid = ${cleanTargetId})
				ORDER BY
					CASE WHEN ub.status IN ('reading', 'planned', 'paused') THEN 0 ELSE 1 END,
					ub.addedat DESC
				LIMIT 1
				FOR UPDATE OF ub
			`;

			if (!row) {
				throw new AppError('Buku tidak ditemukan di rakmu.', 404);
			}

			const userBookId = String(row.userBookId).trim();
			const bookId = String(row.bookId).trim();
			const totalPages = Number(row.totalPages);
			const todayStr = String(row.todayStr);

			if (dbStatus === 'reading' && row.oldStatus !== 'reading') {
				const [cnt] = await tx`
					SELECT COUNT(*)::int AS active_count
					FROM user_book
					WHERE userid = ${userId} AND status = 'reading'
				`;
				const maxConcurrent = Number(row.maxConcurrentBooks ?? 3);
				if (Number(cnt?.active_count ?? 0) >= maxConcurrent) {
					throw new AppError(
						`Batas baca aktif (${maxConcurrent} buku) sudah penuh. Selesaikan, jeda, atau hentikan buku aktif terlebih dahulu.`
					);
				}
			}

			const nextPage = dbStatus === 'finished' ? totalPages : Number(row.currentPage);

			await tx`
				UPDATE user_book
				SET
					status = ${dbStatus},
					dropreason = ${dropReason},
					currentpage = ${nextPage},
					startdate = CASE
						WHEN ${dbStatus} IN ('reading', 'finished') THEN COALESCE(startdate, ${todayStr}::date)
						ELSE startdate
					END,
					enddate = CASE
						WHEN ${dbStatus} = 'finished' THEN GREATEST(COALESCE(startdate, ${todayStr}::date), ${todayStr}::date)
						ELSE NULL
					END
				WHERE userbookid = ${userBookId}
			`;

			if (dbStatus === 'finished') {
				await tx`
					UPDATE reading_schedule
					SET status = 'completed'
					WHERE userbookid = ${userBookId} AND status = 'active'
				`;
				await evaluateAndAwardBadgesTx(tx, userId);
			} else if (dbStatus === 'dropped') {
				await tx`
					UPDATE reading_schedule
					SET status = 'cancelled'
					WHERE userbookid = ${userBookId} AND status = 'active'
				`;
			}

			return {
				id: bookId,
				userBookId,
				title: row.title,
				author: row.author,
				publisher: row.publisher ?? undefined,
				isbn13: row.isbn13 ? String(row.isbn13).trim() : undefined,
				totalPages,
				currentPage: nextPage,
				status: mapDbStatusToUi(dbStatus),
				dropReason,
				genre: row.genre,
				coverColor: '#0f766e',
				createdAt: new Date(row.addedAt).toISOString(),
				updatedAt: new Date().toISOString()
			};
		});
	} catch (err) {
		if (isPgErrorCode(err, '23505')) {
			throw new AppError('Kamu sudah memiliki salinan aktif buku ini di rakmu.', 409);
		}
		throw err;
	}
}

export async function updateBookDetails(
	input: {
		bookId: string;
		title: string;
		author?: string;
		totalPages: number;
		currentPage?: number;
		genre?: string;
	},
	userId = DEFAULT_USER_ID
): Promise<void> {
	const title = String(input.title ?? '').trim().slice(0, 255);
	const author = input.author?.trim().slice(0, 100) || '';
	const rawTotal = Number(input.totalPages);

	if (!title) throw new AppError('Judul buku wajib diisi.');
	if (!Number.isFinite(rawTotal) || rawTotal < 1) {
		throw new AppError('Total halaman minimal 1.');
	}
	const requestedTotalPages = Math.min(50_000, Math.round(rawTotal));

	const sql = getDb();
	if (!sql) return;

	const cleanTargetId = String(input.bookId ?? '').trim();

	await sql.begin(async (rawTx) => {
		const tx = rawTx as unknown as SqlClient;

		const [ub] = await tx`
			SELECT
				ub.userbookid AS "userBookId",
				ub.bookid AS "bookId",
				ub.status AS "status",
				ub.currentpage AS "currentPage",
				b.title AS "existingTitle",
				b.pagecount AS "existingPageCount",
				COALESCE(b.verificationstatus, 'verified') AS "verificationStatus",
				(SELECT COUNT(*)::int FROM user_book ub2 WHERE ub2.bookid = ub.bookid) AS "shelfCount",
				COALESCE(
					(SELECT string_agg(a.authorname, ', ')
					 FROM book_author ba
					 JOIN author a ON a.authorid = ba.authorid
					 WHERE ba.bookid = b.bookid),
					''
				) AS "existingAuthor",
				COALESCE(
					(SELECT g.genrename
					 FROM book_genre bg
					 JOIN genre g ON g.genreid = bg.genreid
					 WHERE bg.bookid = b.bookid
					 LIMIT 1),
					'General'
				) AS "existingGenre",
				TO_CHAR((NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date, 'YYYY-MM-DD') AS "todayStr"
			FROM user_book ub
			JOIN book b ON b.bookid = ub.bookid
			JOIN app_user u ON u.userid = ub.userid
			WHERE ub.userid = ${userId}
			  AND (ub.bookid = ${cleanTargetId} OR ub.userbookid = ${cleanTargetId})
			ORDER BY
				CASE WHEN ub.status IN ('reading', 'planned', 'paused') THEN 0 ELSE 1 END,
				ub.addedat DESC
			LIMIT 1
			FOR UPDATE OF ub
		`;
		if (!ub) throw new AppError('Buku tidak ditemukan di rakmu.', 404);

		const bookId = String(ub.bookId).trim();
		const userBookId = String(ub.userBookId).trim();
		const todayStr = String(ub.todayStr);
		const existingPageCount = Number(ub.existingPageCount);
		const canEditMasterCatalog =
			String(ub.verificationStatus) === 'pending' && Number(ub.shelfCount) <= 1;

		const metadataChanged =
			title !== String(ub.existingTitle) ||
			requestedTotalPages !== existingPageCount ||
			(Boolean(author) && author !== String(ub.existingAuthor)) ||
			(input.genre !== undefined &&
				(input.genre.trim() || 'General') !== String(ub.existingGenre));

		if (!canEditMasterCatalog && metadataChanged && input.currentPage === undefined) {
			throw new AppError(
				'Metadata buku katalog terverifikasi hanya dapat diubah oleh admin. Kamu tetap bisa memperbarui halaman saat ini.'
			);
		}

		const totalPages = canEditMasterCatalog ? requestedTotalPages : existingPageCount;
		const currentPage =
			input.currentPage !== undefined && Number.isFinite(Number(input.currentPage))
				? Math.max(0, Math.min(totalPages, Math.round(Number(input.currentPage))))
				: undefined;

		if (canEditMasterCatalog) {
			await tx`
				UPDATE book
				SET title = ${title}, pagecount = ${totalPages}
				WHERE bookid = ${bookId}
			`;

			await tx`
				UPDATE user_book
				SET currentpage = LEAST(currentpage, ${totalPages})
				WHERE bookid = ${bookId} AND currentpage > ${totalPages}
			`;

			if (author) {
				const authorId = await upsertAuthorTx(tx, author);
				if (authorId) {
					await tx`DELETE FROM book_author WHERE bookid = ${bookId}`;
					await tx`
						INSERT INTO book_author (bookid, authorid)
						VALUES (${bookId}, ${authorId})
						ON CONFLICT DO NOTHING
					`;
				}
			}

			if (input.genre !== undefined) {
				const genreId = await upsertGenreTx(tx, input.genre || 'General');
				if (genreId) {
					await tx`DELETE FROM book_genre WHERE bookid = ${bookId}`;
					await tx`
						INSERT INTO book_genre (bookid, genreid)
						VALUES (${bookId}, ${genreId})
						ON CONFLICT DO NOTHING
					`;
				}
			}
		}

		const effectivePage =
			currentPage !== undefined ? currentPage : Math.min(Number(ub.currentPage), totalPages);
		let nextStatus = String(ub.status);
		if (effectivePage >= totalPages && nextStatus !== 'finished') {
			nextStatus = 'finished';
		} else if (effectivePage < totalPages && nextStatus === 'finished') {
			nextStatus = 'reading';
		}

		await tx`
			UPDATE user_book
			SET
				currentpage = ${effectivePage},
				status = ${nextStatus},
				dropreason = CASE WHEN ${nextStatus} = 'dropped' THEN dropreason ELSE NULL END,
				startdate = CASE
					WHEN ${nextStatus} IN ('reading', 'finished') THEN COALESCE(startdate, ${todayStr}::date)
					ELSE startdate
				END,
				enddate = CASE
					WHEN ${nextStatus} = 'finished' THEN GREATEST(COALESCE(startdate, ${todayStr}::date), ${todayStr}::date)
					ELSE NULL
				END
			WHERE userbookid = ${userBookId}
		`;

		if (nextStatus === 'finished') {
			await tx`
				UPDATE reading_schedule
				SET status = 'completed'
				WHERE userbookid = ${userBookId} AND status = 'active'
			`;
			await evaluateAndAwardBadgesTx(tx, userId);
		}
	});
}

export async function removeBookFromShelf(bookId: string, userId = DEFAULT_USER_ID): Promise<void> {
	const sql = getDb();
	if (!sql) return;

	const cleanId = bookId.trim();
	const [target] = await sql`
		SELECT userbookid AS "userBookId"
		FROM user_book
		WHERE userid = ${userId} AND (bookid = ${cleanId} OR userbookid = ${cleanId})
		ORDER BY
			CASE WHEN status IN ('reading', 'planned', 'paused') THEN 0 ELSE 1 END,
			addedat DESC
		LIMIT 1
	`;
	if (!target) return;

	await sql`
		DELETE FROM user_book
		WHERE userid = ${userId} AND userbookid = ${String(target.userBookId).trim()}
	`;
}

async function syncActiveSchedulePrediction(userBookId: string, userId: string): Promise<void> {
	const sql = getDb();
	if (!sql) return;

	try {
		const pred = await fetchReadingPrediction(userBookId, userId);
		const avgPages =
			pred?.avgPagesPerDay != null
				? Math.min(9999.99, Math.max(0, Number(pred.avgPagesPerDay)))
				: null;
		const predDate = pred?.predictedFinishDate ?? null;

		await sql`
			UPDATE reading_schedule
			SET
				estimatedpagesperday = ${avgPages},
				predictedfinishdate = ${predDate}::date
			WHERE userbookid = ${userBookId.trim()}
			  AND status = 'active'
		`;
	} catch (err) {
		console.warn('[kutubuku/db] Skipped active schedule prediction sync:', err);
	}
}

export async function createReadingSchedule(
	input: GenerateScheduleInput,
	userId = DEFAULT_USER_ID
) {
	const sql = getDb();
	if (!sql) return mockGenerateSchedule(input);

	const rawTarget = Number(input.targetPagesPerDay);
	if (!Number.isFinite(rawTarget) || rawTarget < 1) {
		throw new AppError('Target halaman harian minimal 1.');
	}
	const targetPages = Math.max(1, Math.min(500, Math.round(rawTarget)));

	const cleanTargetId = String(input.bookId ?? '').trim();

	const created = await sql.begin(async (rawTx) => {
		const tx = rawTx as unknown as SqlClient;

		const [ub] = await tx`
			SELECT
				ub.userbookid AS "userBookId",
				ub.currentpage AS "currentPage",
				ub.status AS "status",
				b.bookid AS "bookId",
				b.title,
				b.pagecount AS "pageCount",
				TO_CHAR((NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date, 'YYYY-MM-DD') AS "todayStr"
			FROM user_book ub
			JOIN book b ON b.bookid = ub.bookid
			JOIN app_user u ON u.userid = ub.userid
			WHERE ub.userid = ${userId}
			  AND (ub.bookid = ${cleanTargetId} OR ub.userbookid = ${cleanTargetId})
			ORDER BY
				CASE WHEN ub.status IN ('reading', 'planned', 'paused') THEN 0 ELSE 1 END,
				ub.addedat DESC
			LIMIT 1
		`;
		if (!ub) {
			throw new AppError('Buku pilihan tidak ditemukan di rakmu.', 404);
		}
		if (ub.status === 'finished' || ub.status === 'dropped') {
			throw new AppError('Tidak dapat membuat jadwal untuk buku yang sudah selesai atau dihentikan.');
		}

		const userBookId = String(ub.userBookId).trim();
		const remainingPages = Number(ub.pageCount) - Number(ub.currentPage);
		if (remainingPages <= 0) {
			throw new AppError('Buku ini tidak memiliki sisa halaman untuk dijadwalkan.');
		}

		const rawDays = (input.activeDaysOfWeek ?? [1, 2, 3, 4, 5, 6, 7])
			.map((d) => Math.round(Number(d)))
			.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7);
		const activeDays = [...new Set(rawDays)].sort((a, b) => a - b);
		if (activeDays.length === 0) activeDays.push(1, 2, 3, 4, 5, 6, 7);

		const sessionsNeeded = Math.ceil(remainingPages / targetPages);

		// Start from today in the user's local timezone so immediate reading days appear on the calendar
		const cursor = new Date(`${ub.todayStr}T00:00:00Z`);
		const upcomingDates: string[] = [];
		let matchedCount = 0;
		let finishDateStr = String(ub.todayStr);

		for (let offset = 0; offset < 3650 && matchedCount < sessionsNeeded; offset++) {
			const isoDay = cursor.getUTCDay() === 0 ? 7 : cursor.getUTCDay();
			if (activeDays.includes(isoDay)) {
				const isoDate = cursor.toISOString().split('T')[0];
				if (upcomingDates.length < 90) {
					upcomingDates.push(isoDate);
				}
				matchedCount++;
				finishDateStr = isoDate;
			}
			cursor.setUTCDate(cursor.getUTCDate() + 1);
		}

		await tx`
			UPDATE reading_schedule
			SET status = 'cancelled'
			WHERE userbookid = ${userBookId} AND status = 'active'
		`;

		const [rsMax] = await tx`
			SELECT COALESCE(MAX(SUBSTRING(scheduleid FROM 3)::int), 0) AS max_num FROM reading_schedule
		`;
		const scheduleId = `RS${String(Number(rsMax?.max_num ?? 0) + 1).padStart(8, '0')}`;

		await tx`
			INSERT INTO reading_schedule (
				scheduleid, userbookid, startdate, targetfinishdate,
				pagesperdaytarget, estimatedpagesperday, predictedfinishdate, status
			)
			VALUES (
				${scheduleId}, ${userBookId}, ${upcomingDates[0]}, ${finishDateStr},
				${targetPages}, NULL, NULL, 'active'
			)
		`;

		for (const dayOfWeek of activeDays) {
			await tx`
				INSERT INTO schedule_reading_day (scheduleid, dayofweek)
				VALUES (${scheduleId}, ${dayOfWeek})
				ON CONFLICT DO NOTHING
			`;
		}

		const [sdMax] = await tx`
			SELECT COALESCE(MAX(SUBSTRING(scheduledayid FROM 3)::int), 0) AS max_num FROM schedule_day
		`;
		let nextSdNum = Number(sdMax?.max_num ?? 0) + 1;

		for (const scheduledDate of upcomingDates) {
			const scheduleDayId = `SD${String(nextSdNum++).padStart(8, '0')}`;
			await tx`
				INSERT INTO schedule_day (scheduleDayID, scheduleID, scheduledDate, targetPages, status)
				VALUES (${scheduleDayId}, ${scheduleId}, ${scheduledDate}, ${targetPages}, 'pending')
			`;
		}

		return {
			userBookId,
			scheduleId,
			targetFinishDate: finishDateStr,
			scheduledDays: upcomingDates.length,
			rationale: input.rationale
		};
	});

	await syncActiveSchedulePrediction(created.userBookId, userId);

	return {
		scheduleId: created.scheduleId,
		targetFinishDate: created.targetFinishDate,
		scheduledDays: created.scheduledDays,
		rationale: created.rationale
	};
}

export async function updateScheduleDayStatus(
	scheduleDayId: string,
	status: 'pending' | 'completed' | 'missed',
	userId = DEFAULT_USER_ID
): Promise<void> {
	const sql = getDb();
	if (!sql) return;

	await sql`
		UPDATE schedule_day
		SET status = ${status}
		WHERE scheduledayid = ${scheduleDayId.trim()}
		  AND EXISTS (
			SELECT 1 FROM reading_schedule rs
			JOIN user_book ub ON ub.userbookid = rs.userbookid
			WHERE rs.scheduleid = schedule_day.scheduleid AND ub.userid = ${userId}
		  )
	`;
}

export async function createReadingSession(
	input: LogSessionInput,
	userId = DEFAULT_USER_ID
): Promise<LogSessionResult> {
	const sql = getDb();

	// Only use mock data when database is unavailable
	if (!sql) {
		return mockLogSession(input);
	}

	const book = await fetchBookById(input.bookId, userId);

	if (!book?.userBookId) {
		throw new AppError('Buku tidak ditemukan di rakmu.', 404);
	}
	const userBookId = book.userBookId;
	const requestedPages = Math.round(Number(input.pagesRead));
	const minutesRead =
		input.minutesRead == null ? null : Math.round(Number(input.minutesRead));
	const trimmedNote = String(input.notes ?? '').trim().slice(0, 2000);

	if (!Number.isSafeInteger(requestedPages) || requestedPages <= 0 || requestedPages > 600) {
		throw new AppError('Jumlah halaman per sesi harus antara 1 hingga 600.');
	}

	if (
		minutesRead !== null &&
		(!Number.isSafeInteger(minutesRead) || minutesRead <= 0 || minutesRead > 1440)
	) {
		throw new AppError('Durasi membaca tidak valid (maksimal 24 jam per sesi).');
	}

	// Anti-spam reading speed & takeaway verification
	if (requestedPages >= 50 && minutesRead === null) {
		throw new AppError('Untuk sesi 50 halaman atau lebih, sertakan durasi membacamu.');
	}

	if (minutesRead !== null && requestedPages > 10 && requestedPages / minutesRead > 5) {
		throw new AppError(
			'Kecepatan baca terlihat tidak wajar (> 5 halaman/menit). Periksa kembali jumlah halaman atau durasi membacamu.'
		);
	}

	const noteWords = trimmedNote
		.split(/\s+/)
		.filter((w) => /[A-Za-z0-9\u00C0-\u024F]/.test(w));
	if (trimmedNote.length < 15 || noteWords.length < 3) {
		throw new AppError(
			'Tulis ringkasan atau kutipan singkat minimal 15 karakter (min. 3 kata) dari bagian yang baru kamu baca.'
		);
	}
	if (/(.)\1{5,}/.test(trimmedNote)) {
		throw new AppError(
			'Catatan bacaan terlihat berulang tidak wajar. Tulis poin nyata dari bacaanmu hari ini.'
		);
	}

	const [dailyGoal, prevStats] = await Promise.all([
		fetchDailyGoal(userId),
		fetchUserStats(userId)
	]);

	const saved = await sql.begin(async (rawTx) => {
		const tx = rawTx as unknown as SqlClient;

		// Prevent duplicate progress log IDs
		await tx`
			LOCK TABLE progress_log
			IN SHARE ROW EXCLUSIVE MODE
		`;

		// Find the book owned by the current user & resolve local today in their timezone
		const [ub] = await tx`
			SELECT
				ub.userbookid AS "userBookId",
				ub.currentpage AS "currentPage",
				ub.status AS "status",
				b.pagecount AS "pageCount",
				u.maxconcurrentbooks AS "maxConcurrentBooks",
				TO_CHAR(u.lastactivitydate, 'YYYY-MM-DD') AS "prevLastActivity",
				TO_CHAR((NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date, 'YYYY-MM-DD') AS "userToday"
			FROM user_book ub
			JOIN book b ON b.bookid = ub.bookid
			JOIN app_user u ON u.userid = ub.userid
			WHERE ub.userid = ${userId}
			  AND ub.userbookid = ${userBookId}
			FOR UPDATE OF ub
		`;

		if (!ub) {
			throw new AppError('Buku tidak ditemukan di database.', 404);
		}

		if (ub.status === 'dropped') {
			throw new AppError('Aktifkan kembali buku ini di rak sebelum mencatat sesi baca.');
		}

		const userToday = String(ub.userToday);
		const streakExtended = String(ub.prevLastActivity ?? '') !== userToday;
		const startPage = Number(ub.currentPage);
		const remainingPages = Number(ub.pageCount) - startPage;

		if (remainingPages <= 0) {
			throw new AppError('Buku ini sudah selesai dibaca.');
		}

		const pagesRead = Math.min(requestedPages, remainingPages);
		const currentPage = startPage + pagesRead;
		const newStatus = currentPage >= Number(ub.pageCount) ? 'finished' : 'reading';

		if (newStatus === 'reading' && ub.status !== 'reading') {
			const [cnt] = await tx`
				SELECT COUNT(*)::int AS active_count
				FROM user_book
				WHERE userid = ${userId} AND status = 'reading'
			`;
			const maxConcurrent = Number(ub.maxConcurrentBooks ?? 3);
			if (Number(cnt?.active_count ?? 0) >= maxConcurrent) {
				throw new AppError(
					`Batas baca aktif (${maxConcurrent} buku) sudah penuh. Selesaikan atau jeda buku aktif terlebih dahulu.`
				);
			}
		}

		// Generate progress log ID
		const [maxLog] = await tx`
			SELECT COALESCE(
				MAX(SUBSTRING(progresslogid FROM 3)::int),
				0
			) AS cnt
			FROM progress_log
		`;

		const plId = `PL${String(Number(maxLog.cnt) + 1).padStart(8, '0')}`;

		// Save reading history anchored to user's local timezone date
		const [log] = await tx`
			INSERT INTO progress_log (
				progresslogid,
				userbookid,
				logdate,
				startpage,
				pagesread,
				currentpage,
				minutesread,
				note
			)
			VALUES (
				${plId},
				${ub.userBookId},
				${userToday}::date,
				${startPage},
				${pagesRead},
				${currentPage},
				${minutesRead},
				${trimmedNote}
			)
			RETURNING
				TO_CHAR(logdate, 'YYYY-MM-DD') AS "loggedAt",
				createdat AS "createdAt"
		`;

		// Update book progress safely respecting enddate >= startdate
		await tx`
			UPDATE user_book
			SET
				currentpage = ${currentPage},
				status = ${newStatus},
				dropreason = NULL,
				startdate = COALESCE(startdate, ${userToday}::date),
				enddate = CASE
					WHEN ${newStatus} = 'finished'
						THEN GREATEST(COALESCE(startdate, ${userToday}::date), ${userToday}::date)
					ELSE NULL
				END
			WHERE userbookid = ${ub.userBookId}
		`;

		// Update reading streak using user's local timezone date
		await tx`
			UPDATE app_user
			SET
				currentstreak = CASE
					WHEN lastactivitydate = ${userToday}::date
						THEN GREATEST(currentstreak, 1)
					WHEN lastactivitydate = ${userToday}::date - 1
						THEN currentstreak + 1
					ELSE 1
				END,
				longeststreak = GREATEST(
					longeststreak,
					CASE
						WHEN lastactivitydate = ${userToday}::date
							THEN GREATEST(currentstreak, 1)
						WHEN lastactivitydate = ${userToday}::date - 1
							THEN currentstreak + 1
						ELSE 1
					END
				),
				lastactivitydate = ${userToday}::date
			WHERE userid = ${userId}
		`;

		// Auto-complete today's scheduled day once daily pages for this book meet targetPages
		await tx`
			UPDATE schedule_day sd
			SET status = 'completed'
			FROM reading_schedule rs
			WHERE sd.scheduleid = rs.scheduleid
			  AND rs.userbookid = ${ub.userBookId}
			  AND rs.status = 'active'
			  AND sd.scheduleddate = ${userToday}::date
			  AND sd.status = 'pending'
			  AND (
				SELECT COALESCE(SUM(pl.pagesread), 0)
				FROM progress_log pl
				WHERE pl.userbookid = ${ub.userBookId} AND pl.logdate = ${userToday}::date
			  ) >= sd.targetpages
		`;

		// Auto-complete active reading schedule if book just finished
		if (newStatus === 'finished') {
			await tx`
				UPDATE reading_schedule
				SET status = 'completed'
				WHERE userbookid = ${ub.userBookId} AND status = 'active'
			`;
		}

		// Evaluate & award any newly earned achievement badges
		const newlyUnlockedBadges = await evaluateAndAwardBadgesTx(tx, userId);

		return {
			plId,
			startPage,
			pagesRead,
			currentPage,
			newStatus,
			streakExtended,
			newlyUnlockedBadges,
			loggedAt: String(log.loggedAt),
			createdAt: new Date(log.createdAt).toISOString()
		};
	});

	// Sync live prediction into reading_schedule and retrieve updated user statistics
	const [stats] = await Promise.all([
		fetchUserStats(userId),
		saved.newStatus !== 'finished'
			? syncActiveSchedulePrediction(userBookId, userId)
			: Promise.resolve()
	]);
	const xpEarned = 10 + saved.pagesRead;

	return {
		session: {
			id: saved.plId,
			bookId: book.id,
			startPage: saved.startPage,
			pagesRead: saved.pagesRead,
			currentPage: saved.currentPage,
			minutesRead,
			notes: trimmedNote,
			xpEarned,
			loggedAt: saved.loggedAt,
			createdAt: saved.createdAt
		},
		xpEarned,
		newStreak: stats.streakDays,
		streakExtended: saved.streakExtended,
		totalXp: stats.totalXp,
		currentLevel: stats.currentLevel,
		previousLevel: prevStats.currentLevel,
		bookUpdated: {
			...book,
			currentPage: saved.currentPage,
			status: saved.newStatus === 'finished' ? 'completed' : 'reading',
			updatedAt: saved.createdAt
		},
		isGoalNewlyMet:
			stats.todayPagesRead >= dailyGoal.targetPages &&
			stats.todayPagesRead - saved.pagesRead < dailyGoal.targetPages,
		newlyUnlockedBadges: saved.newlyUnlockedBadges
	};
}
