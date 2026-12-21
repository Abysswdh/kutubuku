import { redirect } from '@sveltejs/kit';
import {
	fetchSobatDirectory,
	fetchSobatFeed,
	fetchSobatLeaderboard
} from '$lib/server/sobat';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user?.userId) {
		redirect(303, '/auth?mode=login');
	}
	const userId = locals.user.userId;
	const [feed, leaderboard, directory] = await Promise.all([
		fetchSobatFeed(userId, locals.lang),
		fetchSobatLeaderboard(userId),
		fetchSobatDirectory(userId)
	]);

	return {
		feed,
		leaderboard,
		directory
	};
};
