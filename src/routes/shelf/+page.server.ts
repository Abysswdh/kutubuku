import { redirect } from '@sveltejs/kit';
import { fetchVerifiedCatalog } from '$lib/server/catalog';
import { fetchUserStats } from '$lib/server/repository';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, parent, url }) => {
	if (!locals.user?.userId) {
		redirect(303, '/auth?mode=login');
	}
	const userId = locals.user.userId;
	const [layoutData, catalogBooks] = await Promise.all([
		parent(),
		fetchVerifiedCatalog(userId, 100)
	]);

	const stats = layoutData.stats ?? (await fetchUserStats(userId));
	const initialTab = url.searchParams.get('tab') === 'catalog' ? 'catalog' : 'shelf';

	return {
		books: layoutData.books,
		catalogBooks,
		stats,
		initialTab
	};
};
