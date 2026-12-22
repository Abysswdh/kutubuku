import { fetchGenreNames } from '$lib/server/catalog';
import { getDb } from '$lib/server/db';
import {
	fetchBadges,
	fetchBooks,
	fetchDailyGoal,
	fetchRecentSessions,
	fetchUserStats,
	fetchWeekDays,
	fetchWeeklyPlan
} from '$lib/server/repository';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals, cookies }) => {
	const rawAdminTab = cookies.get('kutubuku_admin_tab');
	const adminDefaultTab =
		rawAdminTab === 'catalog' || rawAdminTab === 'users' || rawAdminTab === 'badges'
			? rawAdminTab
			: 'queue';

	const genres = await fetchGenreNames();

	if (!locals.user || locals.user.role === 'admin') {
		let adminPendingCount = 0;
		if (locals.user?.role === 'admin') {
			const sql = getDb();
			if (sql) {
				try {
					const [row] = await sql`
						SELECT COUNT(*)::int AS cnt FROM book WHERE verificationstatus = 'pending'
					`;
					adminPendingCount = Number(row?.cnt ?? 0);
				} catch {
					adminPendingCount = 0;
				}
			}
		}

		return {
			lang: locals.lang,
			avatar: locals.avatar,
			user: locals.user,
			stats: null,
			dailyGoal: null,
			weeklyPlan: null,
			recentSessions: [],
			books: [],
			weekDays: [],
			badges: [],
			genres,
			adminPendingCount,
			adminDefaultTab
		};
	}

	const userId = locals.user.userId;
	const [stats, dailyGoal, weeklyPlan, recentSessions, books, weekDays, badges] = await Promise.all([
		fetchUserStats(userId),
		fetchDailyGoal(userId),
		fetchWeeklyPlan(userId),
		fetchRecentSessions(5, userId),
		fetchBooks(userId),
		fetchWeekDays(userId),
		fetchBadges(userId)
	]);

	return {
		lang: locals.lang,
		avatar: locals.avatar,
		user: locals.user,
		stats,
		dailyGoal,
		weeklyPlan,
		recentSessions,
		books,
		weekDays,
		badges,
		genres,
		adminPendingCount: 0,
		adminDefaultTab
	};
};
