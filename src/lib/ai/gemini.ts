import type { Lang } from '$lib/i18n';

export const GEMINI_STORAGE_KEY = 'kutubuku_gemini_api_key';
export const GEMINI_STUDIO_URL = 'https://aistudio.google.com/apikey';

const GEMINI_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash'] as const;

export function getStoredGeminiKey(): string {
	if (typeof window === 'undefined') return '';
	try {
		return (window.localStorage.getItem(GEMINI_STORAGE_KEY) ?? '').trim();
	} catch {
		return '';
	}
}

export function saveStoredGeminiKey(apiKey: string): void {
	if (typeof window === 'undefined') return;
	const clean = apiKey.trim();
	try {
		if (!clean) {
			window.localStorage.removeItem(GEMINI_STORAGE_KEY);
		} else {
			window.localStorage.setItem(GEMINI_STORAGE_KEY, clean);
		}
	} catch {
		// ignore storage quota / privacy mode errors
	}
}

export function clearStoredGeminiKey(): void {
	if (typeof window === 'undefined') return;
	try {
		window.localStorage.removeItem(GEMINI_STORAGE_KEY);
	} catch {
		// ignore
	}
}

export function hasStoredGeminiKey(): boolean {
	return getStoredGeminiKey().length >= 20;
}

interface GeminiCallResult {
	ok: boolean;
	text?: string;
	model?: string;
	status?: number;
	error?: string;
}

async function callGemini(
	apiKey: string,
	prompt: string,
	options?: { json?: boolean; maxOutputTokens?: number }
): Promise<GeminiCallResult> {
	const cleanKey = apiKey.trim();
	if (!cleanKey) {
		return { ok: false, error: 'API key kosong.' };
	}

	let lastError = 'Gagal menghubungi Gemini API.';
	let lastStatus = 0;

	for (const model of GEMINI_MODELS) {
		try {
			const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
			const res = await fetch(endpoint, {
				method: 'POST',
				headers: {
					'Content-Type': 'application/json',
					'x-goog-api-key': cleanKey
				},
				body: JSON.stringify({
					contents: [{ role: 'user', parts: [{ text: prompt }] }],
					generationConfig: {
						temperature: 0.4,
						maxOutputTokens: options?.maxOutputTokens ?? 300,
						...(options?.json ? { responseMimeType: 'application/json' } : {})
					}
				})
			});

			lastStatus = res.status;

			if (!res.ok) {
				const errBody = await res.json().catch(() => null);
				const apiMsg = String(errBody?.error?.message ?? '');
				// If model isn't found on this key, try next fallback model
				if (res.status === 404) {
					lastError = apiMsg || `Model ${model} not found`;
					continue;
				}
				return {
					ok: false,
					status: res.status,
					error: apiMsg || `HTTP ${res.status}`
				};
			}

			const data = await res.json();
			const text = data?.candidates?.[0]?.content?.parts
				?.map((p: { text?: string }) => p.text ?? '')
				.join('')
				.trim();

			if (!text) {
				return { ok: false, status: res.status, error: 'Respons Gemini kosong.' };
			}

			return { ok: true, text, model, status: res.status };
		} catch {
			lastError = 'Tidak dapat terhubung ke server Google Gemini. Periksa koneksi internetmu.';
		}
	}

	return { ok: false, status: lastStatus, error: lastError };
}

export async function testGeminiKey(
	apiKey: string,
	lang: Lang = 'id'
): Promise<{ ok: boolean; model?: string; message: string }> {
	const cleanKey = apiKey.trim();
	if (cleanKey.length < 20) {
		return {
			ok: false,
			message:
				lang === 'id'
					? 'Format API key terlalu pendek. Pastikan kamu menyalin seluruh kunci dari Google AI Studio.'
					: 'API key looks too short. Make sure you copied the full key from Google AI Studio.'
		};
	}

	const res = await callGemini(cleanKey, 'Reply with exactly the word READY.', {
		maxOutputTokens: 16
	});

	if (!res.ok) {
		if (res.status === 400 || res.status === 401 || res.status === 403) {
			return {
				ok: false,
				message:
					lang === 'id'
						? 'API key tidak valid atau belum aktif. Coba buat kunci baru di Google AI Studio.'
						: 'API key is invalid or unauthorized. Try creating a fresh key in Google AI Studio.'
			};
		}
		if (res.status === 429) {
			return {
				ok: false,
				message:
					lang === 'id'
						? 'Kuota gratis Gemini sedang penuh sementara. Tunggu sebentar lalu coba lagi.'
						: 'Free-tier Gemini quota temporarily reached. Wait a moment and retry.'
			};
		}
		return {
			ok: false,
			message:
				res.error ||
				(lang === 'id' ? 'Gagal menguji koneksi Gemini.' : 'Failed to verify Gemini connection.')
		};
	}

	return {
		ok: true,
		model: res.model,
		message:
			lang === 'id'
				? `Terhubung ke Google Gemini (${res.model})!`
				: `Connected to Google Gemini (${res.model})!`
	};
}

export async function verifyReadingTakeaway(params: {
	apiKey: string;
	bookTitle: string;
	bookAuthor: string;
	startPage: number;
	endPage: number;
	pagesRead: number;
	note: string;
	lang: Lang;
}): Promise<{ ok: boolean; coherent: boolean; feedback: string }> {
	const languageLabel = params.lang === 'id' ? 'Bahasa Indonesia (santai dan suportif, tanpa emoji)' : 'natural encouraging English (no emojis)';

	const prompt = [
		`You are Kutu, a friendly reading journal companion for the app Kutubuku.`,
		`A reader logged ${params.pagesRead} pages (pages ${params.startPage} to ${params.endPage}) of "${params.bookTitle}" by ${params.bookAuthor || 'Unknown Author'}.`,
		`Their reading takeaway note is: """${params.note.trim()}"""`,
		`Evaluate whether this note looks like a genuine reading takeaway/thought (even brief or personal) versus obvious spam/keyboard mashing/unrelated filler.`,
		`Respond strictly as JSON with keys:`,
		`- "coherent": boolean (true if genuine takeaway, false if obvious spam/gibberish)`,
		`- "feedback": string (1-2 concise sentences in ${languageLabel}: if coherent, give a warm specific reflection on their takeaway; if not coherent, gently ask them to write one real thing they remember from the pages they read).`
	].join('\n');

	const res = await callGemini(params.apiKey, prompt, { json: true, maxOutputTokens: 220 });
	if (!res.ok || !res.text) {
		return {
			ok: false,
			coherent: true,
			feedback:
				params.lang === 'id'
					? 'Kutu AI sedang tidak bisa dihubungi. Kamu tetap bisa menyimpan sesi baca seperti biasa.'
					: 'Kutu AI is temporarily unreachable. You can still save your session normally.'
		};
	}

	try {
		const cleaned = res.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
		const parsed = JSON.parse(cleaned);
		return {
			ok: true,
			coherent: Boolean(parsed.coherent),
			feedback:
				typeof parsed.feedback === 'string' && parsed.feedback.trim()
					? parsed.feedback.trim()
					: params.lang === 'id'
						? 'Catatan bacaanmu terlihat bagus!'
						: 'Your reading note looks great!'
		};
	} catch {
		return {
			ok: true,
			coherent: true,
			feedback: res.text.slice(0, 260)
		};
	}
}

export async function generateScheduleAdvice(params: {
	apiKey: string;
	books: {
		title: string;
		remainingPages: number;
		targetPagesPerDay: number;
		daysPerWeek: number;
		targetFinishDate?: string;
		predictedFinishDate?: string;
	}[];
	lang: Lang;
}): Promise<{ ok: boolean; summary: string; tips: string[]; error?: string }> {
	const languageLabel =
		params.lang === 'id'
			? 'Bahasa Indonesia yang ringkas, hangat, dan praktis (tanpa emoji)'
			: 'concise, warm, actionable English (no emojis)';

	const bookLines = params.books
		.map(
			(b, i) =>
				`${i + 1}. "${b.title}" — ${b.remainingPages} pages left, target ${b.targetPagesPerDay} pages/session across ${b.daysPerWeek} days/week` +
				(b.targetFinishDate ? `, target finish ${b.targetFinishDate}` : '') +
				(b.predictedFinishDate ? `, predicted finish ${b.predictedFinishDate}` : ', no sessions logged yet')
		)
		.join('\n');

	const prompt = [
		`You are Kutu, a practical reading schedule coach for Kutubuku.`,
		`Here are the reader's active scheduled books:`,
		bookLines,
		`Give brief, realistic coaching to help them stay consistent without burning out.`,
		`Respond strictly as JSON with keys:`,
		`- "summary": string (1 crisp sentence summarizing their current schedule load in ${languageLabel})`,
		`- "tips": array of 3 short practical strings (each under 18 words, in ${languageLabel}, referencing their real book titles where helpful).`
	].join('\n');

	const res = await callGemini(params.apiKey, prompt, { json: true, maxOutputTokens: 320 });
	if (!res.ok || !res.text) {
		return {
			ok: false,
			summary: '',
			tips: [],
			error:
				res.error ||
				(params.lang === 'id'
					? 'Gagal meminta saran dari Kutu AI.'
					: 'Could not get advice from Kutu AI.')
		};
	}

	try {
		const cleaned = res.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
		const parsed = JSON.parse(cleaned);
		const summary = typeof parsed.summary === 'string' ? parsed.summary.trim() : '';
		const tips = Array.isArray(parsed.tips)
			? parsed.tips
					.filter((item: unknown): item is string => typeof item === 'string' && item.trim().length > 0)
					.slice(0, 3)
			: [];
		return { ok: true, summary, tips };
	} catch {
		return {
			ok: true,
			summary: res.text.slice(0, 240),
			tips: []
		};
	}
}
