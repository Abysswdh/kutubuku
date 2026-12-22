import { fail, redirect } from '@sveltejs/kit';
import { AVATAR_COOKIE, normalizeAvatar } from '$lib/avatar';
import { completeUserOnboarding } from '$lib/server/auth';
import { addExistingCatalogBookToShelf, fetchVerifiedCatalog } from '$lib/server/catalog';
import { getDb } from '$lib/server/db';
import { createBookOnShelf, createReadingSchedule } from '$lib/server/repository';
import type { Actions, PageServerLoad } from './$types';

interface OnboardingBookEntry {
	mode: 'catalog' | 'custom';
	bookId?: string;
	title?: string;
	author?: string;
	genre?: string;
	totalPages?: number;
	currentPage?: number;
}

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) {
		redirect(303, '/auth');
	}
	if (locals.user.onboarded) {
		redirect(303, '/');
	}

	const catalogBooks = await fetchVerifiedCatalog(undefined, 36);

	return {
		user: locals.user,
		currentYear: new Date().getFullYear(),
		catalogBooks
	};
};

export const actions: Actions = {
	complete: async ({ request, locals, cookies, url }) => {
		if (!locals.user) {
			redirect(303, '/auth');
		}

		const data = await request.formData();
		const userName = String(data.get('userName') ?? '').trim();
		const avatar = normalizeAvatar(String(data.get('avatar') ?? 'reading').trim());
		const timezone = String(data.get('timezone') ?? 'Asia/Jakarta').trim();
		const rawMaxConcurrent = Number(data.get('maxConcurrentBooks') ?? 3);
		const maxConcurrentBooks = Number.isFinite(rawMaxConcurrent)
			? Math.max(1, Math.min(10, Math.round(rawMaxConcurrent)))
			: 3;
		const targetBooks = Number(data.get('targetBooks') ?? 12);
		const targetPages = Number(data.get('targetPages') ?? 3600);

		const preferredDaysRaw = String(data.get('preferredDays') ?? '1,2,3,4,5,6,7');
		const preferredDays = preferredDaysRaw
			.split(',')
			.map((d) => Number(d.trim()))
			.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7);
		const activeDaysOfWeek =
			preferredDays.length > 0
				? [...new Set(preferredDays)].sort((a, b) => a - b)
				: [1, 2, 3, 4, 5, 6, 7];

		const dailyPagesTarget = Math.max(
			5,
			Math.min(200, Math.round(Number(data.get('dailyPagesTarget') ?? 20)) || 20)
		);

		// Parse multi-book shelf payload (fallback to legacy single-book fields if absent)
		let shelfEntries: OnboardingBookEntry[] = [];
		const booksJsonRaw = String(data.get('selectedBooksJson') ?? '').trim();
		if (booksJsonRaw) {
			try {
				const parsed = JSON.parse(booksJsonRaw);
				if (Array.isArray(parsed)) {
					shelfEntries = parsed.slice(0, 12);
				}
			} catch {
				shelfEntries = [];
			}
		}

		if (shelfEntries.length === 0) {
			const selectedCatalogBookId = String(data.get('selectedCatalogBookId') ?? '').trim();
			const firstBookTitle = String(data.get('firstBookTitle') ?? '').trim();
			const firstBookAuthor = String(data.get('firstBookAuthor') ?? '').trim();
			const firstBookGenre = String(data.get('firstBookGenre') ?? '').trim();
			const firstBookPages = Number(data.get('firstBookPages') ?? 0);
			const firstBookCurrentPage = Math.max(
				0,
				Math.round(Number(data.get('firstBookCurrentPage') ?? 0)) || 0
			);

			if (selectedCatalogBookId) {
				shelfEntries.push({
					mode: 'catalog',
					bookId: selectedCatalogBookId,
					currentPage: firstBookCurrentPage
				});
			} else if (firstBookTitle) {
				shelfEntries.push({
					mode: 'custom',
					title: firstBookTitle,
					author: firstBookAuthor,
					genre: firstBookGenre,
					totalPages: firstBookPages,
					currentPage: firstBookCurrentPage
				});
			}
		}

		if (userName.length < 2 || userName.length > 100) {
			return fail(400, { error: 'Nama tampilan harus antara 2 hingga 100 karakter.' });
		}
		if (!Number.isFinite(targetBooks) || targetBooks < 1 || targetBooks > 3650) {
			return fail(400, { error: 'Target buku tahunan harus antara 1 hingga 3.650.' });
		}
		if (!Number.isFinite(targetPages) || targetPages < 100 || targetPages > 1_000_000) {
			return fail(400, { error: 'Target halaman tahunan harus antara 100 hingga 1.000.000.' });
		}

		try {
			await completeUserOnboarding({
				userId: locals.user.userId,
				userName,
				timezone,
				maxConcurrentBooks,
				targetBooks,
				targetPages
			});

			cookies.set(AVATAR_COOKIE, avatar, {
				path: '/',
				httpOnly: false,
				sameSite: 'lax',
				secure: url.protocol === 'https:',
				maxAge: 60 * 60 * 24 * 365
			});

			const activeScheduledBookIds: string[] = [];

			for (let idx = 0; idx < shelfEntries.length; idx++) {
				const entry = shelfEntries[idx];
				const isReadingSlot = idx < maxConcurrentBooks;
				const initialCurrentPage = Math.max(0, Math.round(Number(entry.currentPage ?? 0)) || 0);

				if (entry.mode === 'catalog' && entry.bookId?.trim()) {
					const cleanId = entry.bookId.trim();
					try {
						await addExistingCatalogBookToShelf(
							cleanId,
							locals.user.userId,
							isReadingSlot ? 'reading' : 'planned',
							initialCurrentPage
						);
						if (isReadingSlot) {
							activeScheduledBookIds.push(cleanId);
						}
					} catch (err) {
						console.warn('[kutubuku/onboarding] Skipped catalog book:', cleanId, err);
					}
				} else if (entry.mode === 'custom' && entry.title?.trim()) {
					const rawPages = Number(entry.totalPages ?? 250);
					const safeTotalPages =
						Number.isFinite(rawPages) && rawPages > 0
							? Math.min(50_000, Math.round(rawPages))
							: 250;
					try {
						const created = await createBookOnShelf(
							{
								title: entry.title.trim(),
								author: entry.author?.trim() || 'Unknown Author',
								totalPages: safeTotalPages,
								genre: entry.genre?.trim() || 'General',
								status: isReadingSlot ? 'reading' : 'want_to_read'
							},
							locals.user.userId
						);

						if (initialCurrentPage > 0 && created.userBookId) {
							const sql = getDb();
							if (sql) {
								const safeCurrent = Math.min(
									initialCurrentPage,
									Math.max(0, safeTotalPages - 1)
								);
								await sql`
									UPDATE user_book
									SET currentpage = ${safeCurrent}
									WHERE userbookid = ${created.userBookId} AND userid = ${locals.user.userId}
								`;
							}
						}

						if (isReadingSlot) {
							activeScheduledBookIds.push(created.id);
						}
					} catch (err) {
						console.warn('[kutubuku/onboarding] Skipped custom book:', entry.title, err);
					}
				}
			}

			// Rotate chosen preferred reading days across active reading books (1 clear focus book per day)
			const bookCount = activeScheduledBookIds.length;
			for (let i = 0; i < bookCount; i++) {
				const bookId = activeScheduledBookIds[i];
				let assignedDays: number[];
				if (bookCount === 1) {
					assignedDays = activeDaysOfWeek;
				} else if (bookCount <= activeDaysOfWeek.length) {
					assignedDays = activeDaysOfWeek.filter((_, dayIdx) => dayIdx % bookCount === i);
				} else {
					assignedDays = [activeDaysOfWeek[i % activeDaysOfWeek.length]];
				}
				if (assignedDays.length === 0) {
					assignedDays = [activeDaysOfWeek[0]];
				}

				try {
					await createReadingSchedule(
						{
							bookId,
							targetPagesPerDay: dailyPagesTarget,
							activeDaysOfWeek: assignedDays
						},
						locals.user.userId
					);
				} catch (err) {
					console.warn('[kutubuku/onboarding] Skipped auto schedule:', bookId, err);
				}
			}
		} catch (err) {
			console.error('[kutubuku/onboarding] Failed to complete onboarding:', err);
			return fail(400, { error: 'Gagal menyimpan pengaturan onboarding. Silakan coba lagi.' });
		}

		redirect(303, '/');
	}
};
