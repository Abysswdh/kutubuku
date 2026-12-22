import { json } from '@sveltejs/kit';
import { AVATAR_COOKIE, normalizeAvatar } from '$lib/avatar';
import { LANG_COOKIE } from '$lib/i18n';
import { changeUserPassword, updateReaderSettings } from '$lib/server/auth';
import { toSafeError } from '$lib/server/errors';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, cookies, locals, url }) => {
	if (!locals.user) {
		return json({ ok: false, error: 'Unauthorized' }, { status: 401 });
	}
	if (locals.user.role === 'admin') {
		return json({ ok: false, error: 'Use /api/admin/settings for admin accounts.' }, { status: 403 });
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

		if (typeof body.avatar === 'string' && body.avatar.trim()) {
			const cleanAvatar = normalizeAvatar(body.avatar.trim());
			cookies.set(AVATAR_COOKIE, cleanAvatar, {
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

		const hasProfilePayload =
			body.userName !== undefined ||
			body.timezone !== undefined ||
			body.maxConcurrentBooks !== undefined ||
			body.targetBooks !== undefined ||
			body.targetPages !== undefined;

		if (hasProfilePayload) {
			const nextUserName =
				body.userName !== undefined ? String(body.userName).trim() : undefined;
			const nextTimezone =
				body.timezone !== undefined ? String(body.timezone).trim() : undefined;
			const nextMaxConcurrent =
				body.maxConcurrentBooks !== undefined ? Number(body.maxConcurrentBooks) : undefined;
			const nextTargetBooks =
				body.targetBooks !== undefined ? Number(body.targetBooks) : undefined;
			const nextTargetPages =
				body.targetPages !== undefined ? Number(body.targetPages) : undefined;

			if (nextUserName !== undefined && (nextUserName.length < 2 || nextUserName.length > 100)) {
				return json(
					{ ok: false, error: 'Nama tampilan harus antara 2–100 karakter.' },
					{ status: 400 }
				);
			}
			if (
				nextMaxConcurrent !== undefined &&
				(!Number.isFinite(nextMaxConcurrent) || nextMaxConcurrent < 1 || nextMaxConcurrent > 10)
			) {
				return json(
					{ ok: false, error: 'Batas buku bersamaan harus antara 1 hingga 10.' },
					{ status: 400 }
				);
			}
			if (nextTargetBooks !== undefined && (!Number.isFinite(nextTargetBooks) || nextTargetBooks < 1)) {
				return json({ ok: false, error: 'Target buku tahunan minimal 1.' }, { status: 400 });
			}
			if (
				nextTargetPages !== undefined &&
				(!Number.isFinite(nextTargetPages) || nextTargetPages < 100)
			) {
				return json(
					{ ok: false, error: 'Target halaman tahunan minimal 100.' },
					{ status: 400 }
				);
			}

			await updateReaderSettings({
				userId: locals.user.userId,
				userName: nextUserName,
				timezone: nextTimezone,
				maxConcurrentBooks: nextMaxConcurrent,
				targetBooks: nextTargetBooks,
				targetPages: nextTargetPages
			});
		}

		return json({ ok: true });
	} catch (err) {
		const { message, status } = toSafeError(err, 'Gagal menyimpan pengaturan.');
		return json({ ok: false, error: message }, { status });
	}
};
