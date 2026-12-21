import { error } from '@sveltejs/kit';
import { t } from '$lib/i18n';
import { fetchPublicProfile } from '$lib/server/catalog';
import { getDb } from '$lib/server/db';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ params, locals }) => {
	const profile = await fetchPublicProfile(params.userId);
	if (!profile) {
		error(404, {
			message: t(
				locals.lang,
				'Profil pembaca tidak ditemukan.',
				'Reader profile not found.'
			)
		});
	}

	let isFollowing = false;
	if (locals.user && locals.user.role !== 'admin' && locals.user.userId !== profile.userId) {
		const sql = getDb();
		if (sql) {
			try {
				const [row] = await sql`
					SELECT 1 FROM user_sobat
					WHERE userid = ${locals.user.userId} AND sobatuserid = ${profile.userId}
					LIMIT 1
				`;
				isFollowing = Boolean(row);
			} catch {
				isFollowing = false;
			}
		}
	}

	return {
		profile,
		isLoggedIn: Boolean(locals.user),
		isAdminViewer: locals.user?.role === 'admin',
		isSelf: locals.user?.userId === profile.userId,
		isFollowing
	};
};
