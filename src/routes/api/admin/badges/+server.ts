import { json } from '@sveltejs/kit';
import { adminCreateBadge, adminDeleteBadge } from '$lib/server/catalog';
import { toSafeError } from '$lib/server/errors';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user || locals.user.role !== 'admin') {
		return json({ ok: false, error: 'Forbidden: Admin access required' }, { status: 403 });
	}

	try {
		const body = await request.json();
		const badgeId = await adminCreateBadge({
			badgeName: String(body.badgeName ?? ''),
			description: String(body.description ?? ''),
			criteriaType: body.criteriaType,
			criteriaValue: Number(body.criteriaValue)
		});
		return json({ ok: true, badgeId });
	} catch (err) {
		const { message, status } = toSafeError(err, 'Gagal membuat lencana.');
		return json({ ok: false, error: message }, { status });
	}
};

export const DELETE: RequestHandler = async ({ request, locals }) => {
	if (!locals.user || locals.user.role !== 'admin') {
		return json({ ok: false, error: 'Forbidden: Admin access required' }, { status: 403 });
	}

	try {
		const body = await request.json();
		const badgeId = String(body.badgeId ?? '').trim();
		if (!badgeId) {
			return json({ ok: false, error: 'ID lencana wajib diisi.' }, { status: 400 });
		}
		await adminDeleteBadge(badgeId);
		return json({ ok: true });
	} catch (err) {
		const { message, status } = toSafeError(err, 'Gagal menghapus lencana.');
		return json({ ok: false, error: message }, { status });
	}
};
