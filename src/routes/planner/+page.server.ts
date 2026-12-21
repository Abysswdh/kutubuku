import { redirect } from '@sveltejs/kit';
import {
	fetchScheduleDays,
	fetchUserStats,
	fetchWeekDays,
	fetchWeeklyPlan
} from '$lib/server/repository';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, parent }) => {
	if (!locals.user?.userId) {
		redirect(303, '/auth?mode=login');
	}
	const userId = locals.user.userId;
	const [layoutData, weekDays, scheduleDays] = await Promise.all([
		parent(),
		fetchWeekDays(userId),
		fetchScheduleDays(userId)
	]);

	return {
		weekDays,
		weeklyPlan: layoutData.weeklyPlan ?? (await fetchWeeklyPlan(userId)),
		scheduleDays,
		stats: layoutData.stats ?? (await fetchUserStats(userId)),
		books: layoutData.books
	};
};
