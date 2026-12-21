import { json } from '@sveltejs/kit';
import { LANG_COOKIE } from '$lib/i18n';
import { changeUserPassword, updateAccountProfile } from '$lib/server/auth';
import { toSafeError } from '$lib/server/errors';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies, locals, url }) => {
	if (!locals.user || locals.user.role !== 'admin') {
		return json({ ok: false, error: 'Forbidden: Admin access required' }, { status: 403 });
	}

	try {
		const body = await request.json();

		if (body.lang === 'id' || body.lang === 'en') {
			cookies.set(LANG_COOKIE, body.lang, {
				path: '/',
				httpOnly: false,
				sameSite: 'lax',
				secure: url.protocol === 'https:',
				maxAge: 60 * 60 * 24 * 365
			});
		}

		if (
			body.adminDefaultTab === 'queue' ||
			body.adminDefaultTab === 'catalog' ||
			body.adminDefaultTab === 'users' ||
			body.adminDefaultTab === 'badges'
		) {
			cookies.set('kutubuku_admin_tab', body.adminDefaultTab, {
				path: '/',
				httpOnly: false,
				sameSite: 'lax',
				secure: url.protocol === 'https:',
				maxAge: 60 * 60 * 24 * 365
			});
		}

		if (body.currentPassword !== undefined || body.newPassword !== undefined) {
			const result = await changeUserPassword({
				userId: locals.user.userId,
				currentPassword: String(body.currentPassword ?? ''),
				newPassword: String(body.newPassword ?? '')
			});
			if (!result.ok) {
				return json({ ok: false, error: result.error }, { status: 400 });
			}
		}

		if (body.userName !== undefined || body.timezone !== undefined) {
			const userName = String(body.userName ?? locals.user.userName).trim();
			const timezone = String(body.timezone ?? locals.user.timezone).trim() || 'Asia/Jakarta';
			if (userName.length < 2 || userName.length > 100) {
				return json(
					{ ok: false, error: 'Nama tampilan harus antara 2–100 karakter.' },
					{ status: 400 }
				);
			}
			await updateAccountProfile({
				userId: locals.user.userId,
				userName,
				timezone
			});
		}

		return json({ ok: true });
	} catch (err) {
		const { message, status } = toSafeError(err, 'Gagal menyimpan pengaturan admin.');
		return json({ ok: false, error: message }, { status });
	}
};
