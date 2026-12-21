import { json } from '@sveltejs/kit';
import { addExistingCatalogBookToShelf } from '$lib/server/catalog';
import { toSafeError } from '$lib/server/errors';
import {
	changeBookShelfStatus,
	createBookOnShelf,
	removeBookFromShelf,
	updateBookDetails
} from '$lib/server/repository';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user?.userId) {
		return json({ ok: false, error: 'Unauthorized' }, { status: 401 });
	}
	try {
		const body = await request.json();
		if (typeof body.existingBookId === 'string' && body.existingBookId.trim()) {
			await addExistingCatalogBookToShelf(
				body.existingBookId,
				locals.user.userId,
				body.status === 'reading' ? 'reading' : 'planned'
			);
			return json({ ok: true });
		}
		const book = await createBookOnShelf(body, locals.user.userId);
		return json({ ok: true, book });
	} catch (err) {
		const { message, status } = toSafeError(err, 'Gagal menambahkan buku.');
		return json({ ok: false, error: message }, { status });
	}
};

export const PATCH: RequestHandler = async ({ request, locals }) => {
	if (!locals.user?.userId) {
		return json({ ok: false, error: 'Unauthorized' }, { status: 401 });
	}
	try {
		const body = await request.json();
		const book = await changeBookShelfStatus(body, locals.user.userId);
		return json({ ok: true, book });
	} catch (err) {
		const { message, status } = toSafeError(err, 'Gagal memperbarui status buku.');
		return json({ ok: false, error: message }, { status });
	}
};

export const PUT: RequestHandler = async ({ request, locals }) => {
	if (!locals.user?.userId) {
		return json({ ok: false, error: 'Unauthorized' }, { status: 401 });
	}
	try {
		const body = await request.json();
		await updateBookDetails(
			{
				bookId: String(body.bookId ?? ''),
				title: String(body.title ?? ''),
				author: typeof body.author === 'string' ? body.author : undefined,
				totalPages: Number(body.totalPages),
				currentPage: body.currentPage !== undefined ? Number(body.currentPage) : undefined,
				genre: typeof body.genre === 'string' ? body.genre : undefined
			},
			locals.user.userId
		);
		return json({ ok: true });
	} catch (err) {
		const { message, status } = toSafeError(err, 'Gagal memperbarui detail buku.');
		return json({ ok: false, error: message }, { status });
	}
};

export const DELETE: RequestHandler = async ({ request, locals }) => {
	if (!locals.user?.userId) {
		return json({ ok: false, error: 'Unauthorized' }, { status: 401 });
	}
	try {
		const body = await request.json();
		const bookId = String(body.bookId ?? '').trim();
		if (!bookId) {
			return json({ ok: false, error: 'ID buku wajib diisi.' }, { status: 400 });
		}
		await removeBookFromShelf(bookId, locals.user.userId);
		return json({ ok: true });
	} catch (err) {
		const { message, status } = toSafeError(err, 'Gagal menghapus buku dari rak.');
		return json({ ok: false, error: message }, { status });
	}
};
