import { fail, redirect } from '@sveltejs/kit';
import { completeUserOnboarding } from '$lib/server/auth';
import { addExistingCatalogBookToShelf, fetchVerifiedCatalog } from '$lib/server/catalog';
import { getDb } from '$lib/server/db';
import { createBookOnShelf, createReadingSchedule } from '$lib/server/repository';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) {
		redirect(303, '/auth');
	}
	if (locals.user.onboarded) {
		redirect(303, '/');
	}

	const catalogBooks = await fetchVerifiedCatalog(undefined, 24);

	return {
		user: locals.user,
		currentYear: new Date().getFullYear(),
		catalogBooks
	};
};

export const actions: Actions = {
	complete: async ({ request, locals }) => {
		if (!locals.user) {
			redirect(303, '/auth');
		}

		const data = await request.formData();
		const userName = String(data.get('userName') ?? '').trim();
		const timezone = String(data.get('timezone') ?? 'Asia/Jakarta').trim();
		const maxConcurrentBooks = Number(data.get('maxConcurrentBooks') ?? 3);
		const targetBooks = Number(data.get('targetBooks') ?? 12);
		const targetPages = Number(data.get('targetPages') ?? 3600);

		const preferredDaysRaw = String(data.get('preferredDays') ?? '1,2,3,4,5,6,7');
		const preferredDays = preferredDaysRaw
			.split(',')
			.map((d) => Number(d.trim()))
			.filter((d) => Number.isInteger(d) && d >= 1 && d <= 7);
		const activeDaysOfWeek =
			preferredDays.length > 0 ? [...new Set(preferredDays)].sort((a, b) => a - b) : [1, 2, 3, 4, 5, 6, 7];

		const dailyPagesTarget = Math.max(
			5,
			Math.min(200, Math.round(Number(data.get('dailyPagesTarget') ?? 20)) || 20)
		);

		const selectedCatalogBookId = String(data.get('selectedCatalogBookId') ?? '').trim();
		const firstBookTitle = String(data.get('firstBookTitle') ?? '').trim();
		const firstBookAuthor = String(data.get('firstBookAuthor') ?? '').trim();
		const firstBookGenre = String(data.get('firstBookGenre') ?? '').trim();
		const firstBookPages = Number(data.get('firstBookPages') ?? 0);
		const firstBookCurrentPage = Math.max(0, Math.round(Number(data.get('firstBookCurrentPage') ?? 0)) || 0);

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

			let scheduledBookId: string | null = null;

			if (selectedCatalogBookId) {
				await addExistingCatalogBookToShelf(
					selectedCatalogBookId,
					locals.user.userId,
					'reading',
					firstBookCurrentPage
				);
				scheduledBookId = selectedCatalogBookId;
			} else if (firstBookTitle) {
				const safeTotalPages =
					Number.isFinite(firstBookPages) && firstBookPages > 0
						? Math.min(50_000, Math.round(firstBookPages))
						: 250;
				const created = await createBookOnShelf(
					{
						title: firstBookTitle,
						author: firstBookAuthor || 'Unknown Author',
						totalPages: safeTotalPages,
						genre: firstBookGenre || 'General',
						status: 'reading'
					},
					locals.user.userId
				);
				scheduledBookId = created.id;

				if (firstBookCurrentPage > 0 && created.userBookId) {
					const sql = getDb();
					if (sql) {
						const safeCurrent = Math.min(firstBookCurrentPage, Math.max(0, safeTotalPages - 1));
						await sql`
							UPDATE user_book
							SET currentpage = ${safeCurrent}
							WHERE userbookid = ${created.userBookId} AND userid = ${locals.user.userId}
						`;
					}
				}
			}

			if (scheduledBookId) {
				try {
					await createReadingSchedule(
						{
							bookId: scheduledBookId,
							targetPagesPerDay: dailyPagesTarget,
							activeDaysOfWeek
						},
						locals.user.userId
					);
				} catch (err) {
					console.warn('[kutubuku/onboarding] Skipped auto schedule:', err);
				}
			}
		} catch (err) {
			console.error('[kutubuku/onboarding] Failed to complete onboarding:', err);
			return fail(400, { error: 'Gagal menyimpan pengaturan onboarding. Silakan coba lagi.' });
		}

		redirect(303, '/');
	}
};
