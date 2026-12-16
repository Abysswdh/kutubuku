import { redirect } from '@sveltejs/kit';
import { getUserAuthMethod } from '$lib/server/auth';
import { fetchReadingChallenge } from '$lib/server/repository';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, cookies }) => {
	if (!locals.user) {
		redirect(303, '/auth');
	}
	const [challenge, authMethod] = await Promise.all([
		locals.user.role === 'admin'
			? Promise.resolve(null)
			: fetchReadingChallenge(locals.user.userId),
		getUserAuthMethod(locals.user.userId)
	]);
	const rawAdminTab = cookies.get('kutubuku_admin_tab');
	const adminDefaultTab =
		rawAdminTab === 'catalog' || rawAdminTab === 'users' || rawAdminTab === 'badges'
			? rawAdminTab
			: 'queue';

	return {
		user: locals.user,
		challenge,
		authMethod,
		adminDefaultTab,
		currentYear: new Date().getFullYear(),
		lang: locals.lang
	};
};
