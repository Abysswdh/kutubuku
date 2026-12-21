import type postgres from 'postgres';
import { getDb } from '$lib/server/db';
import { AppError, isPgErrorCode } from '$lib/server/errors';

type SqlClient = postgres.Sql;

export type VerificationStatus = 'pending' | 'verified' | 'rejected';

export interface CatalogBook {
	bookId: string;
	title: string;
	author: string;
	publisher: string;
	genre: string;
	isbn13: string | null;
	pageCount: number;
	verificationStatus: VerificationStatus;
	onShelf: boolean;
	shelfCount?: number;
	submittedBy?: string | null;
}

export interface PublicProfileData {
	userId: string;
	userName: string;
	initials: string;
	streakDays: number;
	longestStreak: number;
	totalXp: number;
	currentLevel: number;
	memberSince: string;
	challenge: {
		year: number;
		targetBooks: number;
		completedBooks: number;
		targetPages: number;
		completedPages: number;
	} | null;
	badges: { id: string; title: string; description: string }[];
	books: {
		bookId: string;
		title: string;
		author: string;
		genre: string;
		status: string;
		currentPage: number;
		totalPages: number;
	}[];
}

export interface AdminStats {
	pendingBooks: number;
	verifiedBooks: number;
	totalUsers: number;
	totalPagesLogged: number;
}

export interface AdminUserRow {
	userId: string;
	userName: string;
	userEmail: string;
	role: 'user' | 'admin';
	authMethod: 'google' | 'email';
	registerDate: string;
	booksCount: number;
	streakDays: number;
}

export interface AdminBadgeRow {
	badgeId: string;
	badgeName: string;
	description: string;
	criteriaType: 'streak_days' | 'books_finished' | 'pages_read';
	criteriaValue: number;
	unlockedCount: number;
}

function getInitials(name: string): string {
	return (
		name
			.trim()
			.split(/\s+/)
			.filter(Boolean)
			.slice(0, 2)
			.map((p) => p[0]?.toUpperCase() ?? '')
			.join('') || 'KB'
	);
}

async function resolveOrCreatePublisher(tx: SqlClient, publisherName: string): Promise<string> {
	const clean = publisherName.trim().slice(0, 255) || 'Independent Press';
	const [existing] = await tx`
		SELECT publisherid FROM publisher WHERE LOWER(publishername) = ${clean.toLowerCase()} LIMIT 1
	`;
	if (existing?.publisherid) return String(existing.publisherid).trim();

	const [maxRow] = await tx`SELECT COALESCE(MAX(SUBSTRING(publisherid FROM 3)::int), 0) AS max_num FROM publisher`;
	const publisherId = `PU${String(Number(maxRow?.max_num ?? 0) + 1).padStart(8, '0')}`;
	await tx`INSERT INTO publisher (publisherid, publishername) VALUES (${publisherId}, ${clean})`;
	return publisherId;
}

async function resolveOrCreateAuthor(tx: SqlClient, authorName: string): Promise<string | null> {
	const clean = authorName.trim().slice(0, 100);
	if (!clean || clean === 'Unknown Author') return null;

	const [existing] = await tx`
		SELECT authorid FROM author WHERE LOWER(authorname) = ${clean.toLowerCase()} LIMIT 1
	`;
	if (existing?.authorid) return String(existing.authorid).trim();

	const [maxRow] = await tx`SELECT COALESCE(MAX(SUBSTRING(authorid FROM 3)::int), 0) AS max_num FROM author`;
	const authorId = `AU${String(Number(maxRow?.max_num ?? 0) + 1).padStart(8, '0')}`;
	await tx`INSERT INTO author (authorid, authorname) VALUES (${authorId}, ${clean})`;
	return authorId;
}

async function resolveOrCreateGenre(tx: SqlClient, genreName: string): Promise<string | null> {
	const clean = genreName.trim().slice(0, 100);
	if (!clean) return null;

	const [existing] = await tx`
		SELECT genreid FROM genre WHERE LOWER(genrename) = ${clean.toLowerCase()} LIMIT 1
	`;
	if (existing?.genreid) return String(existing.genreid).trim();

	const [maxRow] = await tx`SELECT COALESCE(MAX(SUBSTRING(genreid FROM 3)::int), 0) AS max_num FROM genre`;
	const genreId = `GN${String(Number(maxRow?.max_num ?? 0) + 1).padStart(8, '0')}`;
	await tx`INSERT INTO genre (genreid, genrename) VALUES (${genreId}, ${clean})`;
	return genreId;
}

export async function fetchGenreNames(): Promise<string[]> {
	const sql = getDb();
	if (!sql) return [];
	try {
		const rows = await sql`
			SELECT DISTINCT genrename AS "genreName"
			FROM genre
			WHERE NULLIF(TRIM(genrename), '') IS NOT NULL
			ORDER BY genrename ASC
		`;
		return rows.map((r) => String(r.genreName).trim()).filter(Boolean);
	} catch {
		return [];
	}
}

export async function fetchVerifiedCatalog(userId?: string, limit = 60): Promise<CatalogBook[]> {
	const sql = getDb();
	if (!sql) return [];

	const cleanUserId = userId?.trim() || null;
	const rows = await sql`
		SELECT
			b.bookid AS "bookId",
			b.title,
			b.isbn13,
			b.pagecount AS "pageCount",
			COALESCE(b.verificationstatus, 'verified') AS "verificationStatus",
			COALESCE(p.publishername, 'Independent Press') AS "publisher",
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
				NULLIF(b.description, ''),
				'General'
			) AS "genre",
			CASE
				WHEN ${cleanUserId}::char(10) IS NULL THEN false
				ELSE EXISTS (
					SELECT 1 FROM user_book ub
					WHERE ub.userid = ${cleanUserId} AND ub.bookid = b.bookid
				)
			END AS "onShelf"
		FROM book b
		LEFT JOIN publisher p ON p.publisherid = b.publisherid
		WHERE COALESCE(b.verificationstatus, 'verified') = 'verified'
		ORDER BY b.bookid DESC
		LIMIT ${limit}
	`;

	return rows.map((r) => ({
		bookId: String(r.bookId).trim(),
		title: r.title,
		author: r.author,
		publisher: r.publisher,
		genre: r.genre,
		isbn13: r.isbn13 ? String(r.isbn13).trim() : null,
		pageCount: Number(r.pageCount),
		verificationStatus: 'verified',
		onShelf: Boolean(r.onShelf)
	}));
}

export async function addExistingCatalogBookToShelf(
	bookId: string,
	userId: string,
	status: 'reading' | 'planned' = 'planned',
	initialCurrentPage = 0
): Promise<void> {
	const sql = getDb();
	if (!sql) return;

	const cleanBookId = bookId.trim();
	const cleanUserId = userId.trim();

	const [existing] = await sql`
		SELECT userbookid FROM user_book
		WHERE userid = ${cleanUserId} AND bookid = ${cleanBookId}
		  AND status IN ('planned', 'reading', 'paused')
		LIMIT 1
	`;
	if (existing) return;

	const [bookRow] = await sql`
		SELECT pagecount AS "pageCount"
		FROM book
		WHERE bookid = ${cleanBookId}
		  AND COALESCE(verificationstatus, 'verified') = 'verified'
		LIMIT 1
	`;
	if (!bookRow) {
		throw new AppError('Buku katalog terverifikasi tidak ditemukan.', 404);
	}
	const maxSafePage = Math.max(0, Number(bookRow.pageCount) - 1);
	const safePage = Math.max(0, Math.min(Math.round(initialCurrentPage) || 0, maxSafePage));

	const [ubMax] = await sql`SELECT COALESCE(MAX(SUBSTRING(userbookid FROM 3)::int), 0) AS max_num FROM user_book`;
	const userBookId = `UB${String(Number(ubMax?.max_num ?? 0) + 1).padStart(8, '0')}`;

	await sql`
		INSERT INTO user_book (userbookid, userid, bookid, status, currentpage, startdate)
		VALUES (
			${userBookId},
			${cleanUserId},
			${cleanBookId},
			${status},
			${safePage},
			CASE
				WHEN ${status} = 'reading' THEN (
					SELECT (NOW() AT TIME ZONE COALESCE(NULLIF(timezone, ''), 'Asia/Jakarta'))::date
					FROM app_user
					WHERE userid = ${cleanUserId}
					LIMIT 1
				)
				ELSE NULL
			END
		)
	`;
}

export async function fetchPublicProfile(userId: string): Promise<PublicProfileData | null> {
	const sql = getDb();
	if (!sql) return null;

	const cleanId = userId.trim();
	const [user] = await sql`
		SELECT
			u.userid AS "userId",
			u.username AS "userName",
			CASE
				WHEN u.lastactivitydate >= (NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date - 1
					THEN u.currentstreak
				ELSE 0
			END AS "streakDays",
			u.longeststreak AS "longestStreak",
			u.registerdate AS "registerDate",
			COALESCE((
				SELECT SUM(pl.pagesread * 1 + 10)
				FROM progress_log pl
				JOIN user_book ub ON ub.userbookid = pl.userbookid
				WHERE ub.userid = u.userid
			), 0) AS "totalXp"
		FROM app_user u
		WHERE u.userid = ${cleanId}
		  AND COALESCE(u.role, 'user') <> 'admin'
		LIMIT 1
	`;
	if (!user) return null;

	const [challengeRows, badgeRows, bookRows] = await Promise.all([
		sql`
			SELECT
				rc.challengeyear AS "year",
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
			WHERE rc.userid = ${cleanId}
			ORDER BY rc.challengeyear DESC
			LIMIT 1
		`,
		sql`
			SELECT b.badgeid AS "id", b.badgename AS "title", b.description
			FROM user_badge ub
			JOIN badge b ON b.badgeid = ub.badgeid
			WHERE ub.userid = ${cleanId}
			ORDER BY ub.awardedat DESC
		`,
		sql`
			SELECT
				b.bookid AS "bookId",
				b.title,
				b.pagecount AS "totalPages",
				ub.currentpage AS "currentPage",
				ub.status,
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
					NULLIF(b.description, ''),
					'General'
				) AS "genre"
			FROM user_book ub
			JOIN book b ON b.bookid = ub.bookid
			WHERE ub.userid = ${cleanId} AND ub.status IN ('reading', 'finished')
			ORDER BY ub.status DESC, ub.addedat DESC
			LIMIT 12
		`
	]);

	const totalXp = Number(user.totalXp) || 0;
	const currentLevel = Math.floor(totalXp / 200) + 1;
	const ch = challengeRows[0];

	return {
		userId: String(user.userId).trim(),
		userName: user.userName,
		initials: getInitials(user.userName),
		streakDays: Number(user.streakDays),
		longestStreak: Number(user.longestStreak),
		totalXp,
		currentLevel,
		memberSince: new Date(user.registerDate).toISOString().split('T')[0],
		challenge: ch
			? {
					year: Number(ch.year),
					targetBooks: Number(ch.targetBooks),
					completedBooks: Number(ch.completedBooks),
					targetPages: Number(ch.targetPages),
					completedPages: Number(ch.completedPages)
				}
			: null,
		badges: badgeRows.map((b) => ({
			id: String(b.id).trim(),
			title: b.title,
			description: b.description
		})),
		books: bookRows.map((b) => ({
			bookId: String(b.bookId).trim(),
			title: b.title,
			author: b.author,
			genre: b.genre,
			status: b.status,
			currentPage: Number(b.currentPage),
			totalPages: Number(b.totalPages)
		}))
	};
}

export async function fetchAdminDashboard(): Promise<{
	stats: AdminStats;
	books: CatalogBook[];
	users: AdminUserRow[];
	badges: AdminBadgeRow[];
}> {
	const sql = getDb();
	if (!sql) {
		return {
			stats: { pendingBooks: 0, verifiedBooks: 0, totalUsers: 0, totalPagesLogged: 0 },
			books: [],
			users: [],
			badges: []
		};
	}

	const [statsRows, bookRows, userRows, badgeRows] = await Promise.all([
		sql`
			SELECT
				(SELECT COUNT(*)::int FROM book WHERE verificationstatus = 'pending') AS "pendingBooks",
				(SELECT COUNT(*)::int FROM book WHERE COALESCE(verificationstatus, 'verified') = 'verified') AS "verifiedBooks",
				(SELECT COUNT(*)::int FROM app_user WHERE COALESCE(role, 'user') <> 'admin') AS "totalUsers",
				COALESCE((SELECT SUM(pagesread)::int FROM progress_log), 0) AS "totalPagesLogged"
		`,
		sql`
			SELECT
				b.bookid AS "bookId",
				b.title,
				b.isbn13,
				b.pagecount AS "pageCount",
				COALESCE(b.verificationstatus, 'verified') AS "verificationStatus",
				COALESCE(p.publishername, 'Independent Press') AS "publisher",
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
					NULLIF(b.description, ''),
					'General'
				) AS "genre",
				(SELECT COUNT(*)::int FROM user_book ub WHERE ub.bookid = b.bookid) AS "shelfCount",
				(SELECT u.username
				 FROM user_book ub
				 JOIN app_user u ON u.userid = ub.userid
				 WHERE ub.bookid = b.bookid
				 ORDER BY ub.addedat ASC
				 LIMIT 1) AS "submittedBy"
			FROM book b
			LEFT JOIN publisher p ON p.publisherid = b.publisherid
			ORDER BY
				CASE COALESCE(b.verificationstatus, 'verified')
					WHEN 'pending' THEN 0
					WHEN 'verified' THEN 1
					ELSE 2
				END,
				b.bookid DESC
			LIMIT 100
		`,
		sql`
			SELECT
				u.userid AS "userId",
				u.username AS "userName",
				u.useremail AS "userEmail",
				COALESCE(u.role, 'user') AS "role",
				u.passwordhash AS "passwordHash",
				u.registerdate AS "registerDate",
				u.currentstreak AS "streakDays",
				(SELECT COUNT(*)::int FROM user_book ub WHERE ub.userid = u.userid) AS "booksCount"
			FROM app_user u
			ORDER BY CASE COALESCE(u.role, 'user') WHEN 'admin' THEN 0 ELSE 1 END, u.userid DESC
			LIMIT 100
		`,
		sql`
			SELECT
				b.badgeid AS "badgeId",
				b.badgename AS "badgeName",
				b.description,
				b.criteriatype AS "criteriaType",
				b.criteriavalue AS "criteriaValue",
				(SELECT COUNT(*)::int FROM user_badge ub WHERE ub.badgeid = b.badgeid) AS "unlockedCount"
			FROM badge b
			ORDER BY b.criteriatype ASC, b.criteriavalue ASC
		`
	]);

	const s = statsRows[0];
	return {
		stats: {
			pendingBooks: Number(s?.pendingBooks ?? 0),
			verifiedBooks: Number(s?.verifiedBooks ?? 0),
			totalUsers: Number(s?.totalUsers ?? 0),
			totalPagesLogged: Number(s?.totalPagesLogged ?? 0)
		},
		books: bookRows.map((r) => ({
			bookId: String(r.bookId).trim(),
			title: r.title,
			author: r.author,
			publisher: r.publisher,
			genre: r.genre,
			isbn13: r.isbn13 ? String(r.isbn13).trim() : null,
			pageCount: Number(r.pageCount),
			verificationStatus: (r.verificationStatus as VerificationStatus) ?? 'verified',
			onShelf: false,
			shelfCount: Number(r.shelfCount ?? 0),
			submittedBy: r.submittedBy ?? null
		})),
		users: userRows.map((u) => ({
			userId: String(u.userId).trim(),
			userName: u.userName,
			userEmail: u.userEmail,
			role: u.role === 'admin' ? 'admin' : 'user',
			authMethod: String(u.passwordHash ?? '').startsWith('oauth:google:') ? 'google' : 'email',
			registerDate: new Date(u.registerDate).toISOString().split('T')[0],
			booksCount: Number(u.booksCount),
			streakDays: Number(u.streakDays)
		})),
		badges: badgeRows.map((b) => ({
			badgeId: String(b.badgeId).trim(),
			badgeName: b.badgeName,
			description: b.description,
			criteriaType: b.criteriaType as AdminBadgeRow['criteriaType'],
			criteriaValue: Number(b.criteriaValue),
			unlockedCount: Number(b.unlockedCount)
		}))
	};
}

export async function fetchAdminExportBooks(): Promise<CatalogBook[]> {
	const sql = getDb();
	if (!sql) return [];

	const rows = await sql`
		SELECT
			b.bookid AS "bookId",
			b.title,
			b.isbn13,
			b.pagecount AS "pageCount",
			COALESCE(b.verificationstatus, 'verified') AS "verificationStatus",
			COALESCE(p.publishername, 'Independent Press') AS "publisher",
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
			) AS "genre",
			(SELECT COUNT(*)::int FROM user_book ub WHERE ub.bookid = b.bookid) AS "shelfCount"
		FROM book b
		LEFT JOIN publisher p ON p.publisherid = b.publisherid
		ORDER BY b.bookid DESC
	`;

	return rows.map((r) => ({
		bookId: String(r.bookId).trim(),
		title: r.title,
		author: r.author,
		publisher: r.publisher,
		genre: r.genre,
		isbn13: r.isbn13 ? String(r.isbn13).trim() : null,
		pageCount: Number(r.pageCount),
		verificationStatus: (r.verificationStatus as VerificationStatus) ?? 'verified',
		onShelf: false,
		shelfCount: Number(r.shelfCount ?? 0)
	}));
}

export async function fetchAdminExportUsers(): Promise<AdminUserRow[]> {
	const sql = getDb();
	if (!sql) return [];

	const rows = await sql`
		SELECT
			u.userid AS "userId",
			u.username AS "userName",
			u.useremail AS "userEmail",
			COALESCE(u.role, 'user') AS "role",
			u.passwordhash AS "passwordHash",
			u.registerdate AS "registerDate",
			CASE
				WHEN u.lastactivitydate >= (NOW() AT TIME ZONE COALESCE(NULLIF(u.timezone, ''), 'Asia/Jakarta'))::date - 1
					THEN u.currentstreak
				ELSE 0
			END AS "streakDays",
			(SELECT COUNT(*)::int FROM user_book ub WHERE ub.userid = u.userid) AS "booksCount"
		FROM app_user u
		ORDER BY u.userid DESC
	`;

	return rows.map((u) => ({
		userId: String(u.userId).trim(),
		userName: u.userName,
		userEmail: u.userEmail,
		role: u.role === 'admin' ? 'admin' : 'user',
		authMethod: String(u.passwordHash ?? '').startsWith('oauth:google:') ? 'google' : 'email',
		registerDate: new Date(u.registerDate).toISOString().split('T')[0],
		booksCount: Number(u.booksCount),
		streakDays: Number(u.streakDays)
	}));
}

export async function adminCreateOfficialBook(input: {
	title: string;
	author: string;
	publisher: string;
	genre: string;
	isbn13?: string;
	pageCount: number;
}): Promise<string> {
	const sql = getDb();
	if (!sql) throw new AppError('Database tidak terhubung.', 503);

	const title = input.title.trim().slice(0, 255);
	const rawPages = Number(input.pageCount);
	if (!title) throw new AppError('Judul buku wajib diisi.');
	if (!Number.isFinite(rawPages) || rawPages < 1) {
		throw new AppError('Jumlah halaman minimal 1.');
	}
	const pageCount = Math.min(50_000, Math.round(rawPages));
	const cleanIsbn = input.isbn13?.replace(/\D/g, '') || null;
	if (cleanIsbn && cleanIsbn.length !== 13) {
		throw new AppError('ISBN-13 harus tepat 13 digit.');
	}

	try {
		return await sql.begin(async (rawTx) => {
			const tx = rawTx as unknown as SqlClient;
			const [bookMax] = await tx`SELECT COALESCE(MAX(SUBSTRING(bookid FROM 3)::int), 0) AS max_num FROM book`;
			const bookId = `BK${String(Number(bookMax?.max_num ?? 0) + 1).padStart(8, '0')}`;
			const publisherId = await resolveOrCreatePublisher(tx, input.publisher);

			await tx`
				INSERT INTO book (bookid, publisherid, title, isbn13, pagecount, verificationstatus)
				VALUES (${bookId}, ${publisherId}, ${title}, ${cleanIsbn}, ${pageCount}, 'verified')
			`;

			const authorId = await resolveOrCreateAuthor(tx, input.author);
			if (authorId) {
				await tx`INSERT INTO book_author (bookid, authorid) VALUES (${bookId}, ${authorId}) ON CONFLICT DO NOTHING`;
			}

			const genreId = await resolveOrCreateGenre(tx, input.genre || 'General');
			if (genreId) {
				await tx`INSERT INTO book_genre (bookid, genreid) VALUES (${bookId}, ${genreId}) ON CONFLICT DO NOTHING`;
			}

			return bookId;
		});
	} catch (err) {
		if (isPgErrorCode(err, '23505')) {
			throw new AppError('ISBN-13 sudah digunakan oleh buku lain.', 409);
		}
		throw err;
	}
}

export async function adminModerateBook(input: {
	bookId: string;
	verificationStatus: VerificationStatus;
	title?: string;
	author?: string;
	publisher?: string;
	genre?: string;
	isbn13?: string;
	pageCount?: number;
}): Promise<void> {
	const sql = getDb();
	if (!sql) throw new AppError('Database tidak terhubung.', 503);

	const bookId = input.bookId.trim();
	const cleanIsbn =
		input.isbn13 !== undefined ? input.isbn13.replace(/\D/g, '') || null : undefined;
	if (cleanIsbn && cleanIsbn.length !== 13) {
		throw new AppError('ISBN-13 harus tepat 13 digit.');
	}

	let safePageCount: number | null = null;
	if (input.pageCount !== undefined) {
		const rawPages = Number(input.pageCount);
		if (!Number.isFinite(rawPages) || rawPages < 1) {
			throw new AppError('Jumlah halaman minimal 1.');
		}
		safePageCount = Math.min(50_000, Math.round(rawPages));
	}

	try {
		await sql.begin(async (rawTx) => {
			const tx = rawTx as unknown as SqlClient;
			const publisherId = input.publisher
				? await resolveOrCreatePublisher(tx, input.publisher)
				: undefined;
			const nextTitle = input.title?.trim().slice(0, 255) || null;

			await tx`
				UPDATE book
				SET
					verificationstatus = ${input.verificationStatus},
					title = COALESCE(${nextTitle}, title),
					pagecount = COALESCE(${safePageCount}, pagecount),
					publisherid = COALESCE(${publisherId ?? null}, publisherid),
					isbn13 = ${cleanIsbn !== undefined ? cleanIsbn : tx`isbn13`}
				WHERE bookid = ${bookId}
			`;

			// Clamp reader progress if admin reduced total page count
			if (safePageCount !== null) {
				await tx`
					UPDATE user_book
					SET currentpage = LEAST(currentpage, ${safePageCount})
					WHERE bookid = ${bookId} AND currentpage > ${safePageCount}
				`;
			}

			if (input.author) {
				const authorId = await resolveOrCreateAuthor(tx, input.author);
				if (authorId) {
					await tx`DELETE FROM book_author WHERE bookid = ${bookId}`;
					await tx`INSERT INTO book_author (bookid, authorid) VALUES (${bookId}, ${authorId}) ON CONFLICT DO NOTHING`;
				}
			}

			if (input.genre) {
				const genreId = await resolveOrCreateGenre(tx, input.genre);
				if (genreId) {
					await tx`DELETE FROM book_genre WHERE bookid = ${bookId}`;
					await tx`INSERT INTO book_genre (bookid, genreid) VALUES (${bookId}, ${genreId}) ON CONFLICT DO NOTHING`;
				}
			}
		});
	} catch (err) {
		if (isPgErrorCode(err, '23505')) {
			throw new AppError('ISBN-13 sudah digunakan oleh buku lain.', 409);
		}
		throw err;
	}
}

export async function adminDeleteBook(bookId: string): Promise<void> {
	const sql = getDb();
	if (!sql) throw new AppError('Database tidak terhubung.', 503);

	const cleanBookId = bookId.trim();
	if (!cleanBookId) throw new AppError('ID buku wajib diisi.');

	await sql.begin(async (rawTx) => {
		const tx = rawTx as unknown as SqlClient;
		await tx`DELETE FROM user_book WHERE bookid = ${cleanBookId}`;
		await tx`DELETE FROM book WHERE bookid = ${cleanBookId}`;
	});
}

export async function adminSetUserRole(
	targetUserId: string,
	role: 'user' | 'admin',
	actingAdminId: string
): Promise<void> {
	const sql = getDb();
	if (!sql) throw new AppError('Database tidak terhubung.', 503);

	const cleanTarget = targetUserId.trim();
	if (cleanTarget === actingAdminId.trim() && role !== 'admin') {
		throw new AppError('Kamu tidak dapat mencabut akses admin milikmu sendiri.');
	}

	await sql`
		UPDATE app_user
		SET role = ${role}
		WHERE userid = ${cleanTarget}
	`;
}

export async function adminCreateBadge(input: {
	badgeName: string;
	description: string;
	criteriaType: 'streak_days' | 'books_finished' | 'pages_read';
	criteriaValue: number;
}): Promise<string> {
	const sql = getDb();
	if (!sql) throw new AppError('Database tidak terhubung.', 503);

	const badgeName = input.badgeName.trim().slice(0, 100);
	const description = input.description.trim().slice(0, 500);
	const rawVal = Number(input.criteriaValue);

	if (!badgeName || !description) {
		throw new AppError('Nama dan deskripsi lencana wajib diisi.');
	}
	if (!Number.isFinite(rawVal) || rawVal < 1 || rawVal > 1_000_000) {
		throw new AppError('Nilai target kriteria harus antara 1 hingga 1.000.000.');
	}
	if (!['streak_days', 'books_finished', 'pages_read'].includes(input.criteriaType)) {
		throw new AppError('Tipe kriteria tidak valid.');
	}
	const criteriaValue = Math.round(rawVal);

	try {
		return await sql.begin(async (rawTx) => {
			const tx = rawTx as unknown as SqlClient;
			const [maxRow] = await tx`SELECT COALESCE(MAX(SUBSTRING(badgeid FROM 3)::int), 0) AS max_num FROM badge`;
			const badgeId = `BD${String(Number(maxRow?.max_num ?? 0) + 1).padStart(8, '0')}`;
			const iconMap = { streak_days: 'flame', books_finished: 'book', pages_read: 'pages' } as const;

			await tx`
				INSERT INTO badge (badgeid, badgename, description, iconurl, criteriatype, criteriavalue)
				VALUES (${badgeId}, ${badgeName}, ${description}, ${iconMap[input.criteriaType]}, ${input.criteriaType}, ${criteriaValue})
			`;
			return badgeId;
		});
	} catch (err) {
		if (isPgErrorCode(err, '23505')) {
			throw new AppError('Lencana dengan nama atau kriteria yang sama sudah ada.', 409);
		}
		throw err;
	}
}

export async function adminDeleteBadge(badgeId: string): Promise<void> {
	const sql = getDb();
	if (!sql) throw new AppError('Database tidak terhubung.', 503);
	await sql`DELETE FROM badge WHERE badgeid = ${badgeId.trim()}`;
}
