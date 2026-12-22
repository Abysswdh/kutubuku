import { error, redirect } from '@sveltejs/kit';
import { t } from '$lib/i18n';
import {
	fetchBookById,
	fetchBookSchedulePlan,
	fetchDailyGoal,
	fetchReadingPrediction,
	fetchSessionsForBook,
	fetchUserStats
} from '$lib/server/repository';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals, parent }) => {
	if (!locals.user?.userId) {
		redirect(303, '/auth?mode=login');
	}
	const userId = locals.user.userId;
	const layoutData = await parent();

	const cleanId = params.id.trim();
	const book =
		layoutData.books.find(
			(b) =>
				(b.id === cleanId || b.userBookId === cleanId) &&
				(b.status === 'reading' || b.status === 'want_to_read' || b.status === 'paused')
		) ??
		layoutData.books.find((b) => b.id === cleanId || b.userBookId === cleanId) ??
		(await fetchBookById(cleanId, userId));

	if (!book) {
		error(404, {
			message: t(
				locals.lang,
				`Buku dengan ID "${params.id}" tidak ditemukan di rakmu.`,
				`Book with ID "${params.id}" was not found on your shelf.`
			)
		});
	}

	const [sessions, dailyGoal, stats, prediction, bookPlan] = await Promise.all([
		fetchSessionsForBook(book.userBookId ?? cleanId, userId),
		layoutData.dailyGoal ? Promise.resolve(layoutData.dailyGoal) : fetchDailyGoal(userId),
		layoutData.stats ? Promise.resolve(layoutData.stats) : fetchUserStats(userId),
		book.userBookId ? fetchReadingPrediction(book.userBookId, userId) : Promise.resolve(null),
		book.userBookId ? fetchBookSchedulePlan(book.userBookId, userId) : Promise.resolve(null)
	]);

	return {
		book,
		sessions,
		dailyGoal,
		stats,
		prediction,
		bookPlan
	};
};