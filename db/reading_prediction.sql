-- ==================================================
-- KUTUBUKU - SMART READING PREDICTION
-- Method: 14-Day Moving Average Forecasting
-- ==================================================

CREATE OR REPLACE FUNCTION calculate_reading_prediction(
    p_user_book_id TEXT,
    p_today DATE DEFAULT
        (NOW() AT TIME ZONE 'Asia/Jakarta')::DATE
)
RETURNS TABLE (
    book_title TEXT,
    total_pages INT,
    current_page INT,
    remaining_pages INT,
    avg_pages_per_day NUMERIC,
    pages_per_hour NUMERIC,
    remaining_minutes INT,
    estimated_days INT,
    predicted_finish_date DATE
)
LANGUAGE SQL
STABLE
AS $$
    WITH book_data AS (
        SELECT
            ub.userBookID,
            b.title,
            b.pageCount,
            ub.currentPage,
            ub.status,
            GREATEST(
                b.pageCount - ub.currentPage, 0
            ) AS remaining
        FROM user_book ub
        JOIN book b ON ub.bookID = b.bookID
        WHERE TRIM(ub.userBookID) = p_user_book_id
    ),

    -- Find the first reading activity
    first_reading AS (
        SELECT MIN(logDate) AS first_date
        FROM progress_log
        WHERE TRIM(userBookID) = p_user_book_id
          AND logDate <= p_today
    ),

    -- Calculate the observation period
    reading_period AS (
        SELECT
            GREATEST(
                first_date, p_today - 13
            ) AS period_start,
            CASE
                WHEN first_date IS NULL THEN 0
                ELSE LEAST(
                    14, p_today - first_date + 1
                )
            END AS observation_days
        FROM first_reading
    ),

    -- Calculate recent reading statistics
    reading_stats AS (
        SELECT
            COALESCE(SUM(pl.pagesRead), 0)
                AS pages_read,

            SUM(pl.pagesRead) FILTER (
                WHERE pl.minutesRead > 0
            ) AS timed_pages,

            SUM(pl.minutesRead) FILTER (
                WHERE pl.minutesRead > 0
            ) AS total_minutes,

            rp.observation_days

        FROM reading_period rp
        LEFT JOIN progress_log pl
            ON TRIM(pl.userBookID) = p_user_book_id
            AND pl.logDate BETWEEN
                rp.period_start AND p_today
        GROUP BY rp.observation_days
    ),

    -- Calculate reading pace and speed
    prediction AS (
        SELECT
            bd.*,

            rs.pages_read::NUMERIC /
                NULLIF(rs.observation_days, 0)
                AS daily_pace,

            rs.timed_pages::NUMERIC /
                NULLIF(rs.total_minutes, 0)
                AS speed_per_minute

        FROM book_data bd
        CROSS JOIN reading_stats rs
    )

    -- Final prediction results
    SELECT
        title::TEXT,
        pageCount,
        currentPage,
        remaining,

        ROUND(daily_pace, 2),

        ROUND(speed_per_minute * 60, 2),

        CASE
            WHEN remaining = 0 THEN 0
            WHEN speed_per_minute > 0 THEN
                CEIL(
                    remaining / speed_per_minute
                )::INT
            ELSE NULL
        END,

        CASE
            WHEN remaining = 0 THEN 0
            WHEN daily_pace > 0
                AND status = 'reading' THEN
                CEIL(remaining / daily_pace)::INT
            ELSE NULL
        END,

        CASE
            WHEN remaining > 0
                AND daily_pace > 0
                AND status = 'reading' THEN
                p_today +
                CEIL(remaining / daily_pace)::INT
            ELSE NULL
        END

    FROM prediction;
$$;