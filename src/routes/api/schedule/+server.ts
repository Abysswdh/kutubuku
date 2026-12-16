import { json } from '@sveltejs/kit';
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
		const message = err instanceof Error ? err.message : 'Failed to generate schedule';
		return json({ ok: false, error: message }, { status: 400 });
	}
};

export const PATCH: RequestHandler = async ({ request, locals }) => {
	if (!locals.user) {
		return json({ ok: false, error: 'Unauthorized' }, { status: 401 });
	}

	try {
		const body = await request.json();
		const scheduleDayId = String(body.scheduleDayId ?? '').trim();
		const status = body.status;
		if (!scheduleDayId || !['pending', 'completed', 'missed'].includes(status)) {
			return json({ ok: false, error: 'Invalid scheduleDayId or status' }, { status: 400 });
		}

		await updateScheduleDayStatus(scheduleDayId, status, locals.user.userId);
		return json({ ok: true });
	} catch (err) {
		const message = err instanceof Error ? err.message : 'Failed to update schedule day';
		return json({ ok: false, error: message }, { status: 400 });
	}
};
