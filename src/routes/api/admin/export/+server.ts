import { json } from '@sveltejs/kit';
import { fetchAdminDashboard } from '$lib/server/catalog';
import type { RequestHandler } from './$types';

function escapeCsv(value: string | number | null | undefined): string {
	const str = value == null ? '' : String(value);
	if (/[",\r\n]/.test(str)) {
		return `"${str.replace(/"/g, '""')}"`;
	}
	return str;
}

export const GET: RequestHandler = async ({ locals, url }) => {
	if (!locals.user || locals.user.role !== 'admin') {
		return json({ ok: false, error: 'Forbidden: Admin access required' }, { status: 403 });
	}

	const type = url.searchParams.get('type') === 'users' ? 'users' : 'books';
	const dashboard = await fetchAdminDashboard();

	if (type === 'users') {
		const header = [
			'userId',
			'userName',
			'userEmail',
			'role',
			'authMethod',
			'registerDate',
			'booksCount',
			'streakDays'
		].join(',');
		const lines = dashboard.users.map((u) =>
			[
				u.userId,
				u.userName,
				u.userEmail,
				u.role,
				u.authMethod,
				u.registerDate,
				u.booksCount,
				u.streakDays
			]
				.map(escapeCsv)
				.join(',')
		);
		const csv = [header, ...lines].join('\r\n');
		return new Response(csv, {
			headers: {
				'Content-Type': 'text/csv; charset=utf-8',
				'Content-Disposition': 'attachment; filename="kutubuku-users.csv"'
			}
		});
	}

	const header = [
		'bookId',
		'title',
		'author',
		'publisher',
		'genre',
		'pageCount',
		'isbn13',
		'verificationStatus',
		'shelfCount'
	].join(',');
	const lines = dashboard.books.map((b) =>
		[
			b.bookId,
			b.title,
			b.author,
			b.publisher,
			b.genre,
			b.pageCount,
			b.isbn13 ?? '',
			b.verificationStatus,
			b.shelfCount ?? 0
		]
			.map(escapeCsv)
			.join(',')
	);
	const csv = [header, ...lines].join('\r\n');
	return new Response(csv, {
		headers: {
			'Content-Type': 'text/csv; charset=utf-8',
			'Content-Disposition': 'attachment; filename="kutubuku-books.csv"'
		}
	});
};
