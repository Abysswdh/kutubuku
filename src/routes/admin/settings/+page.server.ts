import { redirect } from '@sveltejs/kit';
import { getUserAuthMethod } from '$lib/server/auth';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, cookies }) => {
	if (!locals.user || locals.user.role !== 'admin') {
		redirect(303, '/');
	}

	const authMethod = await getUserAuthMethod(locals.user.userId);
	const rawAdminTab = cookies.get('kutubuku_admin_tab');
	const adminDefaultTab =
		rawAdminTab === 'catalog' || rawAdminTab === 'users' || rawAdminTab === 'badges'
			? rawAdminTab
			: 'queue';

	return {
		user: locals.user,
		authMethod,
		adminDefaultTab,
		lang: locals.lang
	};
};
