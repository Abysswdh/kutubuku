import { redirect } from '@sveltejs/kit';
import { getUserAuthMethod } from '$lib/server/auth';
import { fetchReadingChallenge } from '$lib/server/repository';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	if (!locals.user) {
		redirect(303, '/auth');
	}
	if (locals.user.role === 'admin') {
		redirect(303, '/admin/settings');
	}

	const [challenge, authMethod] = await Promise.all([
		fetchReadingChallenge(locals.user.userId),
		getUserAuthMethod(locals.user.userId)
	]);

	return {
		user: locals.user,
		challenge,
		authMethod,
		currentYear: new Date().getFullYear(),
		lang: locals.lang
	};
};
