import { json } from '@sveltejs/kit';
import { toSafeError } from '$lib/server/errors';
import { createReadingSession } from '$lib/server/repository';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user?.userId) {
		return json({ ok: false, error: 'Unauthorized' }, { status: 401 });
	}

	try {
		const body = await request.json();
		const result = await createReadingSession(body, locals.user.userId);
		return json({ ok: true, result });
	} catch (err) {
		const { message, status } = toSafeError(err, 'Gagal mencatat sesi membaca.');
		return json({ ok: false, error: message }, { status });
	}
};