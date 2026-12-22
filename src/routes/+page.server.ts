import { fetchVerifiedCatalog } from '$lib/server/catalog';
import {
	fetchDailyGoal,
	fetchReadingChallenge,
	fetchScheduleDays,
	fetchUserStats,
	fetchWeekDays
} from '$lib/server/repository';
import { fetchSobatFeed } from '$lib/server/sobat';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, parent }) => {
	if (!locals.user) {
		const featuredBooks = await fetchVerifiedCatalog(undefined, 6);
		return {
			isGuest: true as const,
			featuredBooks,
			stats: null,
			dailyGoal: null,
			currentlyReading: undefined,
			todayTasks: [],
			upcomingWeek: [],
			todayIso: '',
			challenge: null,
			sobatPreview: [],
			unlockedBadgesCount: 0,
			totalBadgesCount: 0,
			books: []
		};
	}

	const userId = locals.user.userId;
	const [layoutData, scheduleDays, challenge, sobatFeed] = await Promise.all([
		parent(),
		fetchScheduleDays(userId),
		fetchReadingChallenge(userId),
		fetchSobatFeed(userId, locals.lang)
	]);

	const weekDays =
		layoutData.weekDays.length > 0 ? layoutData.weekDays : await fetchWeekDays(userId);
	const todayIso =
		weekDays[weekDays.length - 1]?.date ?? new Date().toISOString().split('T')[0];

	const books = layoutData.books;
	const todayTasks = scheduleDays.filter((d) => d.scheduledDate === todayIso);

	// Build 7-day rolling schedule preview (today .. today + 6)
	const baseDate = new Date(`${todayIso}T00:00:00Z`);
	const upcomingWeek = Array.from({ length: 7 }, (_, offset) => {
		const d = new Date(baseDate);
		d.setUTCDate(baseDate.getUTCDate() + offset);
		const iso = d.toISOString().split('T')[0];
		const dayTasks = scheduleDays.filter((s) => s.scheduledDate === iso);
		return {
			date: iso,
			dayNum: d.getUTCDate(),
			dow: d.getUTCDay(),
			isToday: offset === 0,
			totalTargetPages: dayTasks.reduce((sum, item) => sum + item.targetPages, 0),
			completedCount: dayTasks.filter((item) => item.status === 'completed').length,
			taskCount: dayTasks.length
		};
	});

	const scheduledPrimaryBookId =
		todayTasks.find((t) => t.status !== 'completed')?.bookId ?? todayTasks[0]?.bookId;
	const currentlyReading =
		(scheduledPrimaryBookId ? books.find((b) => b.id === scheduledPrimaryBookId) : undefined) ??
		books.find((b) => b.status === 'reading');

	const stats = layoutData.stats ?? (await fetchUserStats(userId));
	const dailyGoal = layoutData.dailyGoal ?? (await fetchDailyGoal(userId));
	const badges = layoutData.badges ?? [];

	return {
		isGuest: false as const,
		featuredBooks: [],
		stats,
		dailyGoal,
		currentlyReading,
		todayTasks,
		upcomingWeek,
		todayIso,
		challenge,
		sobatPreview: sobatFeed.slice(0, 2),
		unlockedBadgesCount: badges.filter((b) => Boolean(b.unlockedAt)).length,
		totalBadgesCount: badges.length,
		books
	};
};
