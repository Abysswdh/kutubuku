import { json } from '@sveltejs/kit';
import { createReadingSession } from '$lib/server/repository';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ request, locals }) => {

    if (!locals.user?.userId) {
        return json(
            { ok: false, error: 'Unauthorized' },
            { status: 401 }
        );
    }

    try {
        const body = await request.json();

        const result = await createReadingSession(
            body,
            locals.user.userId
        );

        return json({ ok: true, result });

    } catch (err) {
        console.warn('[kutubuku] Failed to log session:', err);

        return json(
            { ok: false, error: 'Failed to log reading session' },
            { status: 400 }
        );
    }
};