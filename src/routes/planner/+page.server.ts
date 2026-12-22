import { redirect } from '@sveltejs/kit';
import {
	fetchActiveSchedules,
	fetchCalendarSessions,
	fetchScheduleDays,
	fetchUserStats,
	fetchWeekDays
} from '$lib/server/repository';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, parent }) => {
	if (!locals.user?.userId) {
		redirect(303, '/auth?mode=login');
	}
	const userId = locals.user.userId;
	const [layoutData, activeSchedules, scheduleDays, calendarSessions] = await Promise.all([
		parent(),
		fetchActiveSchedules(userId),
		fetchScheduleDays(userId),
		fetchCalendarSessions(userId)
	]);

	const weekDays =
		layoutData.weekDays.length > 0 ? layoutData.weekDays : await fetchWeekDays(userId);
	const todayIso =
		weekDays[weekDays.length - 1]?.date ?? new Date().toISOString().split('T')[0];

	return {
		activeSchedules,
		weeklyPlan: activeSchedules[0] ?? layoutData.weeklyPlan,
		scheduleDays,
		calendarSessions,
		todayIso,
		stats: layoutData.stats ?? (await fetchUserStats(userId)),
		books: layoutData.books
	};
};
