import { redirect } from '@sveltejs/kit';
import { fetchAdminDashboard } from '$lib/server/catalog';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, cookies }) => {
	if (!locals.user || locals.user.role !== 'admin') {
		redirect(303, '/');
	}
	const rawTab = cookies.get('kutubuku_admin_tab');
	const defaultTab =
		rawTab === 'catalog' || rawTab === 'users' || rawTab === 'badges' ? rawTab : 'queue';

	return {
		...(await fetchAdminDashboard()),
		currentUserId: locals.user.userId,
		defaultTab
	};
};
