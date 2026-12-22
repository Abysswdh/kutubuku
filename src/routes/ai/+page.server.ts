import { redirect } from '@sveltejs/kit';
import {
	fetchActiveSchedules,
	fetchReadingChallenge,
	fetchUserStats
} from '$lib/server/repository';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, parent }) => {
	if (!locals.user?.userId) {
		redirect(303, '/auth?mode=login');
	}

	const userId = locals.user.userId;
	const [layoutData, challenge, activeSchedules] = await Promise.all([
		parent(),
		fetchReadingChallenge(userId),
		fetchActiveSchedules(userId)
	]);

	const stats = layoutData.stats ?? (await fetchUserStats(userId));

	return {
		stats,
		challenge,
		books: layoutData.books,
		activeSchedules
	};
};
