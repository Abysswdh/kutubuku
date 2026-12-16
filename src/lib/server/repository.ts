import { getDb } from '$lib/server/db';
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

const DEFAULT_USER_ID = 'US00000001';

function mapDbStatusToUi(status: string): BookStatus {
	if (status === 'finished') return 'completed';
	if (status === 'planned') return 'want_to_read';
	if (status === 'paused' || status === 'dropped' || status === 'reading') return status;
	return 'want_to_read';
}

function mapUiStatusToDb(status: BookStatus): string {
	if (status === 'completed') return 'finished';
	if (status === 'want_to_read') return 'planned';
	return status;
}

/**
 * Fetches all books on the user's shelf by joining `user_book`, `book`, `publisher`, `book_author`, `author`, `book_genre`, `genre`.
 * Falls back to `mock.ts` if `DATABASE_URL` is not configured.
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
		console.warn('[kutubuku/db] Falling back to mock books:', err);
		return mockGetBooks();
	}
}

export async function fetchBookById(bookId: string, userId = DEFAULT_USER_ID): Promise<Book | undefined> {
	const books = await fetchBooks(userId);
	return books.find((b) => b.id === bookId || b.userBookId === bookId) ?? (getDb() ? undefined : mockGetBookById(bookId));
}

export async function fetchCurrentlyReading(userId = DEFAULT_USER_ID): Promise<Book | undefined> {
	const books = await fetchBooks(userId);
	return books.find((b) => b.status === 'reading');
}

export async function fetchUserStats(userId = DEFAULT_USER_ID): Promise<UserStats> {
	const sql = getDb();
	if (!sql) return mockGetUserStats();

	try {
		const [user] = await sql`
			SELECT
				u.userid AS "userId",
				u.username AS "userName",
				u.currentstreak AS "currentStreak",
				u.longeststreak AS "longestStreak",
				u.maxconcurrentbooks AS "maxConcurrentBooks",
				u.lastactivitydate AS "lastActivityDate",
				u.registerdate AS "registerDate",
				COALESCE((
					SELECT SUM(pl.pagesread)
					FROM progress_log pl
					JOIN user_book ub ON ub.userbookid = pl.userbookid
					WHERE ub.userid = u.userid AND pl.logdate = CURRENT_DATE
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

		if (!user) return mockGetUserStats();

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
		console.warn('[kutubuku/db] Falling back to mock userStats:', err);
		return mockGetUserStats();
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
			WHERE ub.userid = ${userId} AND rs.status = 'active'
			ORDER BY rs.createdat DESC
			LIMIT 1
		`;
		const nowIso = new Date().toISOString();
		if (!sched) {
			return {
				id: 'default',
				targetPages: 20,
				targetMinutes: null,
				createdAt: nowIso,
				updatedAt: nowIso
			};
		}
		return {
			id: String(sched.id).trim(),
			targetPages: Number(sched.targetPages),
			targetMinutes: null,
			createdAt: new Date(sched.createdAt).toISOString(),
			updatedAt: new Date(sched.createdAt).toISOString()
		};
	} catch {
		return mockGetDailyGoal();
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
				(SELECT COUNT(*) FROM user_book ub WHERE ub.userid = rc.userid AND ub.status = 'finished') AS "completedBooks",
				COALESCE((SELECT SUM(ub.currentpage) FROM user_book ub WHERE ub.userid = rc.userid), 0) AS "completedPages"
			FROM reading_challenge rc
			WHERE rc.userid = ${userId}
			ORDER BY rc.challengeyear DESC
			LIMIT 1
		`;
		if (!row) {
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
		return {
			challengeId: String(row.challengeId).trim(),
			userId: String(row.userId).trim(),
			challengeYear: Number(row.challengeYear),
			targetBooks: Number(row.targetBooks),
			targetPages: Number(row.targetPages),
			completedBooks: Number(row.completedBooks),
			completedPages: Number(row.completedPages)
		};
	} catch {
		return mockGetReadingChallenge();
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
		if (rows.length === 0) return [];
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
	} catch {
		return mockGetBadges();
	}
}

export async function fetchSessionsForBook(bookId: string, userId = DEFAULT_USER_ID): Promise<ReadingSession[]> {
	const sql = getDb();
	if (!sql) return mockGetSessionsForBook(bookId);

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
			WHERE ub.userid = ${userId} AND (TRIM(ub.bookid) = ${bookId} OR TRIM(ub.userbookid) = ${bookId})
			ORDER BY pl.logdate DESC, pl.createdat DESC
		`;
		if (rows.length === 0) return [];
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
	} catch {
		return mockGetSessionsForBook(bookId);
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
		if (rows.length === 0) return [];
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
	} catch {
		return mockGetRecentSessions(limit);
	}
}

const DAY_LABELS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'] as const;
const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export interface ReadingPrediction {
	remainingPages: number;
	avgPagesPerDay: number | null;
	pagesPerHour: number | null;
	remainingMinutes: number | null;
	estimatedDays: number | null;
	predictedFinishDate: string | null;
}

/**
 * Computes 14-day moving average reading prediction inline without requiring
 * a custom stored PostgreSQL function in Supabase.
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
				SELECT (NOW() AT TIME ZONE 'Asia/Jakarta')::date AS today
			),
			book_data AS (
				SELECT
					ub.userbookid,
					ub.status,
					GREATEST(b.pagecount - ub.currentpage, 0)::int AS remaining
				FROM user_book ub
				JOIN book b ON ub.bookid = b.bookid
				WHERE TRIM(ub.userbookid) = ${cleanUserBookId}
				  AND ub.userid = ${userId}
				LIMIT 1
			),
			first_reading AS (
				SELECT MIN(pl.logdate) AS first_date
				FROM progress_log pl
				CROSS JOIN today_ref tr
				WHERE TRIM(pl.userbookid) = ${cleanUserBookId}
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
					ON TRIM(pl.userbookid) = ${cleanUserBookId}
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
		console.warn('[kutubuku/db] Failed to compute reading prediction:', err);
		return null;
	}
}

export async function fetchWeeklyPlan(userId = DEFAULT_USER_ID): Promise<WeeklyPlanPreview> {
	const sql = getDb();
	if (!sql) return mockGetWeeklyPlan();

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
							(NOW() AT TIME ZONE 'Asia/Jakarta')::date + 1,
							rs.startdate
						)::timestamp,
						rs.targetfinishdate::timestamp,
						INTERVAL '1 day'
					) AS d(read_date)
					WHERE EXISTS (
						SELECT 1
						FROM schedule_reading_day srd
						WHERE srd.scheduleid = rs.scheduleid
						AND srd.dayofweek =
							EXTRACT(ISODOW FROM d.read_date)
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
						(NOW() AT TIME ZONE 'Asia/Jakarta')::date - 13
						AND (NOW() AT TIME ZONE 'Asia/Jakarta')::date
				) AS "historyDays",
				TO_CHAR(rs.targetfinishdate, 'YYYY-MM-DD') AS "targetFinishDate"
			FROM reading_schedule rs
			JOIN user_book ub ON ub.userbookid = rs.userbookid
			JOIN book b ON b.bookid = ub.bookid
			WHERE ub.userid = ${userId} AND rs.status = 'active'
			ORDER BY rs.createdat DESC
			LIMIT 1
		`;

		if (!sched) {
			return {
				targetPagesPerDay: 20,
				recommendedBookTitle: 'No active schedule yet',
				rationale: 'Pick a book from your shelf below to generate a weekly reading schedule.',
				projectedWeeklyPages: 0,
				activeDaysOfWeek: [1, 2, 3, 4, 5, 6, 7]
			};
		}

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

		return {
			scheduleId,
			bookId: String(sched.bookId).trim(),
			targetPagesPerDay,
			estimatedPagesPerDay: pred?.avgPagesPerDay ?? undefined,
			targetFinishDate: sched.targetFinishDate ?? undefined,
			predictedFinishDate: pred?.predictedFinishDate ?? undefined,
			historyDays: Number(sched.historyDays),
			remainingPages,
			remainingReadingDays,
			requiredPagesPerReadingDay:
				remainingReadingDays > 0
					? Math.ceil(remainingPages / remainingReadingDays)
					: undefined,
			recommendedBookTitle: sched.bookTitle,
			rationale: `Reading ${targetPagesPerDay} pages across ${activeDays.length} day${activeDays.length === 1 ? '' : 's'}/week for "${sched.bookTitle}".`,
			projectedWeeklyPages: targetPagesPerDay * activeDays.length,
			activeDaysOfWeek: activeDays
		};
	} catch (err) {
		console.warn('[kutubuku/db] Failed to fetch weekly plan:', err);
		return {
			targetPagesPerDay: 20,
			recommendedBookTitle: 'No active schedule yet',
			rationale: 'Pick a book from your shelf below to generate a weekly reading schedule.',
			projectedWeeklyPages: 0,
			activeDaysOfWeek: [1, 2, 3, 4, 5, 6, 7]
		};
	}
}

export async function fetchScheduleDays(userId = DEFAULT_USER_ID): Promise<ScheduleDayItem[]> {
	const sql = getDb();
	if (!sql) return mockGetScheduleDays();

	try {
		const rows = await sql`
			SELECT
				sd.scheduledayid AS "scheduleDayId",
				sd.scheduleid AS "scheduleId",
				TO_CHAR(sd.scheduleddate, 'YYYY-MM-DD') AS "scheduledDate",
				EXTRACT(DOW FROM sd.scheduleddate)::int AS "dow",
				b.title AS "bookTitle",
				sd.targetpages AS "targetPages",
				sd.status
			FROM schedule_day sd
			JOIN reading_schedule rs ON rs.scheduleid = sd.scheduleid
			JOIN user_book ub ON ub.userbookid = rs.userbookid
			JOIN book b ON b.bookid = ub.bookid
			WHERE ub.userid = ${userId} AND rs.status = 'active'
			ORDER BY sd.scheduleddate ASC
			LIMIT 14
		`;

		return rows.map((r) => ({
			scheduleDayId: String(r.scheduleDayId).trim(),
			scheduleId: String(r.scheduleId).trim(),
			scheduledDate: r.scheduledDate,
			dayName: DAY_NAMES[Number(r.dow)] ?? 'Day',
			bookTitle: r.bookTitle,
			targetPages: Number(r.targetPages),
			status: r.status as ScheduleDayItem['status']
		}));
	} catch (err) {
		console.warn('[kutubuku/db] Failed to fetch schedule days:', err);
		return [];
	}
}

export async function fetchWeekDays(userId = DEFAULT_USER_ID): Promise<WeekDayLog[]> {
	const sql = getDb();
	if (!sql) return mockGetWeekDays();

	try {
		const rows = await sql`
			SELECT
				TO_CHAR(d::date, 'YYYY-MM-DD') AS "date",
				EXTRACT(DOW FROM d::date)::int AS "dow",
				COALESCE(SUM(pl.pagesread), 0)::int AS "pagesRead"
			FROM generate_series(CURRENT_DATE - INTERVAL '6 days', CURRENT_DATE, '1 day') AS d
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
		console.warn('[kutubuku/db] Failed to fetch week days:', err);
		return mockGetWeekDays();
	}
}

// --- Server Mutations (writes to both Mock and DB if connected) ---

export async function createBookOnShelf(
	input: AddBookInput,
	userId = DEFAULT_USER_ID
): Promise<Book> {
	const cleanIsbn = input.isbn13 ? input.isbn13.replace(/\D/g, '') : '';
	if (cleanIsbn.length > 0 && cleanIsbn.length !== 13) {
		throw new Error('ISBN-13 must be exactly 13 digits (or leave blank).');
	}

	const created = mockAddBook({ ...input, isbn13: cleanIsbn || undefined });
	const sql = getDb();
	if (!sql) return created;

	try {
		const [bookMax] = await sql`SELECT COALESCE(MAX(SUBSTRING(bookid FROM 3)::int), 0) AS max_num FROM book`;
		const bookId = `BK${String(Number(bookMax?.max_num ?? 0) + 1).padStart(8, '0')}`;
		const [ubMax] = await sql`SELECT COALESCE(MAX(SUBSTRING(userbookid FROM 3)::int), 0) AS max_num FROM user_book`;
		const userBookId = `UB${String(Number(ubMax?.max_num ?? 0) + 1).padStart(8, '0')}`;
		const dbStatus = mapUiStatusToDb(created.status);

		await sql`
			INSERT INTO book (bookid, publisherid, title, isbn13, pagecount, description, verificationstatus)
			VALUES (${bookId}, 'PU00000001', ${created.title}, ${cleanIsbn || null}, ${created.totalPages}, ${created.genre ?? 'General'}, 'pending')
		`;

		if (created.author && created.author !== 'Unknown Author') {
			const [existingAuthor] = await sql`
				SELECT authorid FROM author WHERE LOWER(authorname) = ${created.author.toLowerCase()} LIMIT 1
			`;
			let authorId = existingAuthor?.authorid ? String(existingAuthor.authorid).trim() : null;
			if (!authorId) {
				const [auMax] = await sql`SELECT COALESCE(MAX(SUBSTRING(authorid FROM 3)::int), 0) AS max_num FROM author`;
				authorId = `AU${String(Number(auMax?.max_num ?? 0) + 1).padStart(8, '0')}`;
				await sql`INSERT INTO author (authorid, authorname) VALUES (${authorId}, ${created.author})`;
			}
			await sql`INSERT INTO book_author (bookid, authorid) VALUES (${bookId}, ${authorId}) ON CONFLICT DO NOTHING`;
		}

		await sql`
			INSERT INTO user_book (userbookid, userid, bookid, status, currentpage, startdate)
			VALUES (${userBookId}, ${userId}, ${bookId}, ${dbStatus}, 0, ${dbStatus === 'reading' ? new Date().toISOString().split('T')[0] : null})
		`;
		return { ...created, id: bookId, userBookId };
	} catch (err) {
		console.warn('[kutubuku/db] Add book fallback to mock:', err);
		return created;
	}
}

export async function changeBookShelfStatus(
	input: UpdateBookStatusInput,
	userId = DEFAULT_USER_ID
): Promise<Book> {
	const updated = mockUpdateBookStatus(input);
	const sql = getDb();
	if (!sql) return updated;

	try {
		const dbStatus = mapUiStatusToDb(input.status);
		const dropReason = input.status === 'dropped' ? (input.dropReason ?? 'other') : null;
		await sql`
			UPDATE user_book
			SET status = ${dbStatus}, dropreason = ${dropReason}
			WHERE userid = ${userId} AND (TRIM(bookid) = ${input.bookId} OR TRIM(userbookid) = ${input.bookId})
		`;
	} catch (err) {
		console.warn('[kutubuku/db] Update status fallback to mock:', err);
	}
	return updated;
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
	const title = input.title.trim();
	const author = input.author?.trim() || '';
	const totalPages = Math.max(1, Math.round(input.totalPages));
	const currentPage =
		input.currentPage !== undefined
			? Math.max(0, Math.min(totalPages, Math.round(input.currentPage)))
			: undefined;
	const genre = input.genre?.trim() || 'General';

	if (!title) throw new Error('Book title is required.');

	const sql = getDb();
	if (!sql) return;

	const [ub] = await sql`
		SELECT ub.userbookid AS "userBookId", ub.bookid AS "bookId"
		FROM user_book ub
		WHERE ub.userid = ${userId} AND (TRIM(ub.bookid) = ${input.bookId} OR TRIM(ub.userbookid) = ${input.bookId})
		LIMIT 1
	`;
	if (!ub) throw new Error('Book not found on your shelf.');

	const bookId = String(ub.bookId).trim();

	await sql`
		UPDATE book
		SET title = ${title}, pagecount = ${totalPages}, description = ${genre}
		WHERE bookid = ${bookId}
	`;

	if (currentPage !== undefined) {
		await sql`
			UPDATE user_book
			SET currentpage = ${currentPage}
			WHERE userbookid = ${ub.userBookId}
		`;
	}

	if (author) {
		const [existingAuthor] = await sql`
			SELECT authorid FROM author WHERE LOWER(authorname) = ${author.toLowerCase()} LIMIT 1
		`;
		let authorId = existingAuthor?.authorid ? String(existingAuthor.authorid).trim() : null;
		if (!authorId) {
			const [auMax] = await sql`SELECT COALESCE(MAX(SUBSTRING(authorid FROM 3)::int), 0) AS max_num FROM author`;
			authorId = `AU${String(Number(auMax?.max_num ?? 0) + 1).padStart(8, '0')}`;
			await sql`INSERT INTO author (authorid, authorname) VALUES (${authorId}, ${author})`;
		}
		await sql`DELETE FROM book_author WHERE bookid = ${bookId}`;
		await sql`INSERT INTO book_author (bookid, authorid) VALUES (${bookId}, ${authorId}) ON CONFLICT DO NOTHING`;
	}
}

export async function removeBookFromShelf(bookId: string, userId = DEFAULT_USER_ID): Promise<void> {
	const sql = getDb();
	if (!sql) return;

	await sql`
		DELETE FROM user_book
		WHERE userid = ${userId} AND (TRIM(bookid) = ${bookId} OR TRIM(userbookid) = ${bookId})
	`;
}

export async function createReadingSchedule(
	input: GenerateScheduleInput,
	userId = DEFAULT_USER_ID
) {
	const sql = getDb();
	if (!sql) return mockGenerateSchedule(input);

	const [ub] = await sql`
		SELECT
			ub.userbookid AS "userBookId",
			ub.currentpage AS "currentPage",
			b.bookid AS "bookId",
			b.title,
			b.pagecount AS "pageCount",
			TO_CHAR(CURRENT_DATE, 'YYYY-MM-DD') AS "todayStr"
		FROM user_book ub
		JOIN book b ON b.bookid = ub.bookid
		WHERE ub.userid = ${userId} AND (TRIM(ub.bookid) = ${input.bookId} OR TRIM(ub.userbookid) = ${input.bookId})
		LIMIT 1
	`;
	if (!ub) {
		throw new Error('Selected book not found on your shelf.');
	}

	const userBookId = String(ub.userBookId).trim();
	const targetPages = Math.max(1, Math.min(500, Math.round(input.targetPagesPerDay)));
	const rawDays = (input.activeDaysOfWeek ?? [1, 2, 3, 4, 5, 6, 7])
		.map((d) => Math.round(d))
		.filter((d) => d >= 1 && d <= 7);
	const activeDays = [...new Set(rawDays)].sort((a, b) => a - b);
	if (activeDays.length === 0) activeDays.push(1, 2, 3, 4, 5, 6, 7);

	const remainingPages = Math.max(1, Number(ub.pageCount) - Number(ub.currentPage));
	const sessionsNeeded = Math.ceil(remainingPages / targetPages);

	const cursor = new Date(`${ub.todayStr}T00:00:00Z`);
	// Start the reading schedule from tomorrow
	cursor.setUTCDate(cursor.getUTCDate() + 1);
	const upcomingDates: string[] = [];
	let matchedCount = 0;
	let finishDateStr = String(ub.todayStr);

	for (let offset = 0; offset < 3650 && matchedCount < sessionsNeeded; offset++) {
		const isoDay = cursor.getUTCDay() === 0 ? 7 : cursor.getUTCDay();
		if (activeDays.includes(isoDay)) {
			const isoDate = cursor.toISOString().split('T')[0];
			if (upcomingDates.length < 7) {
				upcomingDates.push(isoDate);
			}
			matchedCount++;
			finishDateStr = isoDate;
		}
		cursor.setUTCDate(cursor.getUTCDate() + 1);
	}

	await sql`
		UPDATE reading_schedule
		SET status = 'cancelled'
		WHERE userbookid = ${userBookId} AND status = 'active'
	`;

	const [rsMax] = await sql`
		SELECT COALESCE(MAX(SUBSTRING(scheduleid FROM 3)::int), 0) AS max_num FROM reading_schedule
	`;
	const scheduleId = `RS${String(Number(rsMax?.max_num ?? 0) + 1).padStart(8, '0')}`;

	await sql`
		INSERT INTO reading_schedule (
			scheduleid, userbookid, startdate, targetfinishdate,
			pagesperdaytarget, estimatedpagesperday, predictedfinishdate, status
		)
		VALUES (
			${scheduleId}, ${userBookId}, ${upcomingDates[0]}, ${finishDateStr},
			${targetPages}, ${targetPages}, ${finishDateStr}, 'active'
		)
	`;

	for (const dayOfWeek of activeDays) {
		await sql`
			INSERT INTO schedule_reading_day (scheduleid, dayofweek)
			VALUES (${scheduleId}, ${dayOfWeek})
			ON CONFLICT DO NOTHING
		`;
	}

	const [sdMax] = await sql`
		SELECT COALESCE(MAX(SUBSTRING(scheduledayid FROM 3)::int), 0) AS max_num FROM schedule_day
	`;
	let nextSdNum = Number(sdMax?.max_num ?? 0) + 1;

	for (const scheduledDate of upcomingDates) {
		const scheduleDayId = `SD${String(nextSdNum++).padStart(8, '0')}`;
		await sql`
			INSERT INTO schedule_day (scheduleDayID, scheduleID, scheduledDate, targetPages, status)
			VALUES (${scheduleDayId}, ${scheduleId}, ${scheduledDate}, ${targetPages}, 'pending')
		`;
	}

	return {
		scheduleId,
		targetFinishDate: finishDateStr,
		scheduledDays: upcomingDates.length,
		rationale: input.rationale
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

    const book = await fetchBookById(
        input.bookId,
        userId
    );

    if (!book?.userBookId) {
        throw new Error('Book not found.');
    }
	const userBookId = book.userBookId;
    const requestedPages = Math.round(Number(input.pagesRead));
    const minutesRead = input.minutesRead == null
        ? null
        : Math.round(Number(input.minutesRead));

    if (!Number.isSafeInteger(requestedPages) ||
        requestedPages <= 0) {
        throw new Error('Invalid number of pages.');
    }

    if (minutesRead !== null &&
        (!Number.isSafeInteger(minutesRead) || minutesRead <= 0)) {
        throw new Error('Invalid reading duration.');
    }

    const dailyGoal = await fetchDailyGoal(userId);

    const saved = await sql.begin(async (tx) => {

        // Prevent duplicate progress log IDs
        await tx`
            LOCK TABLE progress_log
            IN SHARE ROW EXCLUSIVE MODE
        `;

        // Find the book owned by the current user
        const [ub] = await tx`
            SELECT
                ub.userbookid AS "userBookId",
                ub.currentpage AS "currentPage",
                b.pagecount AS "pageCount"
            FROM user_book ub
            JOIN book b
                ON b.bookid = ub.bookid
            WHERE ub.userid = ${userId}
			AND ub.userbookid = ${userBookId}
			FOR UPDATE OF ub
        `;

        if (!ub) {
            throw new Error('Book not found in database.');
        }

        const startPage = Number(ub.currentPage);
        const remainingPages =
            Number(ub.pageCount) - startPage;

        if (remainingPages <= 0) {
            throw new Error('Book is already completed.');
        }

        const pagesRead = Math.min(
            requestedPages,
            remainingPages
        );

        const currentPage = startPage + pagesRead;

        const newStatus =
            currentPage >= Number(ub.pageCount)
                ? 'finished'
                : 'reading';

        // Generate progress log ID
        const [maxLog] = await tx`
            SELECT COALESCE(
                MAX(SUBSTRING(progresslogid FROM 3)::int),
                0
            ) AS cnt
            FROM progress_log
        `;

        const plId = `PL${String(
            Number(maxLog.cnt) + 1
        ).padStart(8, '0')}`;

        // Save reading history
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
                CURRENT_DATE,
                ${startPage},
                ${pagesRead},
                ${currentPage},
                ${minutesRead},
                ${input.notes ?? null}
            )
            RETURNING
                TO_CHAR(logdate, 'YYYY-MM-DD') AS "loggedAt",
                createdat AS "createdAt"
        `;

        // Update actual book progress
        await tx`
            UPDATE user_book
            SET
                currentpage = ${currentPage},
                status = ${newStatus},
                dropreason = NULL,
                startdate = COALESCE(startdate, CURRENT_DATE),
                enddate = CASE
                    WHEN ${newStatus} = 'finished'
                        THEN CURRENT_DATE
                    ELSE NULL
                END
            WHERE userbookid = ${ub.userBookId}
        `;

        // Update reading streak
        await tx`
            UPDATE app_user
            SET
                currentstreak = CASE
                    WHEN lastactivitydate = CURRENT_DATE
                        THEN currentstreak
                    WHEN lastactivitydate = CURRENT_DATE - 1
                        THEN currentstreak + 1
                    ELSE 1
                END,
                longeststreak = GREATEST(
                    longeststreak,
                    CASE
                        WHEN lastactivitydate = CURRENT_DATE
                            THEN currentstreak
                        WHEN lastactivitydate = CURRENT_DATE - 1
                            THEN currentstreak + 1
                        ELSE 1
                    END
                ),
                lastactivitydate = CURRENT_DATE
            WHERE userid = ${userId}
        `;

        return {
            plId,
            startPage,
            pagesRead,
            currentPage,
            newStatus,
            loggedAt: String(log.loggedAt),
            createdAt: new Date(log.createdAt).toISOString()
        };
    });

    // Retrieve updated user statistics
    const stats = await fetchUserStats(userId);
    const xpEarned = 10 + saved.pagesRead;

    return {
        session: {
            id: saved.plId,
            bookId: book.id,
            startPage: saved.startPage,
            pagesRead: saved.pagesRead,
            currentPage: saved.currentPage,
            minutesRead,
            notes: input.notes ?? null,
            xpEarned,
            loggedAt: saved.loggedAt,
            createdAt: saved.createdAt
        },
        xpEarned,
        newStreak: stats.streakDays,
        totalXp: stats.totalXp,
        currentLevel: stats.currentLevel,
        bookUpdated: {
            ...book,
            currentPage: saved.currentPage,
            status: saved.newStatus === 'finished'
                ? 'completed'
                : 'reading',
            updatedAt: saved.createdAt
        },
        isGoalNewlyMet:
            stats.todayPagesRead >= dailyGoal.targetPages &&
            stats.todayPagesRead - saved.pagesRead <
                dailyGoal.targetPages
    };
}
