import { error } from '@sveltejs/kit';
import {
    fetchBookById,
    fetchDailyGoal,
    fetchSessionsForBook,
    fetchUserStats
} from '$lib/server/repository';

import { getDb } from '$lib/server/db';
import type { PageServerLoad } from './$types';

// Fetch reading prediction from PostgreSQL
async function fetchReadingPrediction(
    userBookId: string,
    userId: string
) {
    const sql = getDb();

    if (!sql) return null;

    try {
        const [prediction] = await sql`
            SELECT
                p.remaining_pages,
                p.avg_pages_per_day,
                p.pages_per_hour,
                p.remaining_minutes,
                p.estimated_days,
                TO_CHAR(
                    p.predicted_finish_date,
                    'YYYY-MM-DD'
                ) AS predicted_finish_date
            FROM user_book ub
            CROSS JOIN LATERAL
                calculate_reading_prediction(
                    TRIM(ub.userbookid)
                ) p
            WHERE ub.userbookid = ${userBookId}
              AND ub.userid = ${userId}
        `;

        if (!prediction) return null;

        return {
            remainingPages: Number(
                prediction.remaining_pages
            ),
            avgPagesPerDay:
                prediction.avg_pages_per_day === null
                    ? null
                    : Number(prediction.avg_pages_per_day),
            pagesPerHour:
                prediction.pages_per_hour === null
                    ? null
                    : Number(prediction.pages_per_hour),
            remainingMinutes:
                prediction.remaining_minutes === null
                    ? null
                    : Number(prediction.remaining_minutes),
            estimatedDays:
                prediction.estimated_days === null
                    ? null
                    : Number(prediction.estimated_days),
            predictedFinishDate:
                prediction.predicted_finish_date as string | null
        };
    } catch {
        console.warn(
            '[kutubuku] Failed to fetch reading prediction'
        );
        return null;
    }
}

export const load: PageServerLoad = async ({
    params,
    locals
}) => {
    const userId = locals.user?.userId;

    const book = await fetchBookById(
        params.id,
        userId
    );

    if (!book) {
        error(404, {
            message: `Book with ID "${params.id}" not found.`
        });
    }

    const [sessions, dailyGoal, stats, prediction] =
        await Promise.all([
            fetchSessionsForBook(params.id, userId),
            fetchDailyGoal(userId),
            fetchUserStats(userId),

            book.userBookId && userId
                ? fetchReadingPrediction(
                    book.userBookId,
                    userId
                )
                : Promise.resolve(null)
        ]);

    return {
        book,
        sessions,
        dailyGoal,
        stats,
        prediction
    };
};