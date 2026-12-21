export class AppError extends Error {
	readonly status: number;

	constructor(message: string, status = 400) {
		super(message);
		this.name = 'AppError';
		this.status = status;
	}
}

export function isPgErrorCode(err: unknown, code: string): boolean {
	return Boolean(
		err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === code
	);
}

/**
 * Converts unknown errors into safe client-facing responses without leaking
 * internal PostgreSQL constraint, table, column, or connection details.
 */
export function toSafeError(
	err: unknown,
	fallbackMessage: string
): { message: string; status: number } {
	if (err instanceof AppError) {
		return { message: err.message, status: err.status };
	}

	if (isPgErrorCode(err, '23505')) {
		return { message: 'Data duplikat terdeteksi. Silakan periksa inputmu.', status: 409 };
	}
	if (isPgErrorCode(err, '23503')) {
		return { message: 'Referensi data tidak ditemukan.', status: 400 };
	}
	if (isPgErrorCode(err, '23514') || isPgErrorCode(err, '22001') || isPgErrorCode(err, '22003')) {
		return { message: 'Nilai input tidak valid atau melebihi batas.', status: 400 };
	}

	console.error('[kutubuku/api] Unexpected server error:', err);
	return { message: fallbackMessage, status: 500 };
}
