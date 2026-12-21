import { json } from '@sveltejs/kit';
import { toSafeError } from '$lib/server/errors';
import { createReadingSchedule, updateScheduleDayStatus } from '$lib/server/repository';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) {
		return json({ ok: false, error: 'Unauthorized' }, { status: 401 });
	}

	try {
		const body = await request.json();
		const { bookId, targetPagesPerDay, activeDaysOfWeek } = body;

		const schedule = await createReadingSchedule(
			{
				bookId: String(bookId ?? ''),
				targetPagesPerDay: Number(targetPagesPerDay),
				activeDaysOfWeek: Array.isArray(activeDaysOfWeek)
					? activeDaysOfWeek.map(Number)
					: undefined
			},
			locals.user.userId
		);

		return json({ ok: true, ...schedule });
	} catch (err) {
		const { message, status } = toSafeError(err, 'Gagal membuat jadwal baca.');
		return json({ ok: false, error: message }, { status });
	}
};

export const PATCH: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) {
		return json({ ok: false, error: 'Unauthorized' }, { status: 401 });
	}

	try {
		const body = await request.json();
		const scheduleDayId = String(body.scheduleDayId ?? '').trim();
		const statusVal = body.status;
		if (!scheduleDayId || !['pending', 'completed', 'missed'].includes(statusVal)) {
			return json({ ok: false, error: 'Status atau ID jadwal tidak valid.' }, { status: 400 });
		}

		await updateScheduleDayStatus(scheduleDayId, statusVal, locals.user.userId);
		return json({ ok: true });
	} catch (err) {
		const { message, status } = toSafeError(err, 'Gagal memperbarui jadwal harian.');
		return json({ ok: false, error: message }, { status });
	}
};
