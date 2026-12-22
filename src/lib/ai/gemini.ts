import type { Lang } from '$lib/i18n';

export const GEMINI_STORAGE_KEY = 'kutubuku_gemini_api_key';
export const GEMINI_STUDIO_URL = 'https://aistudio.google.com/apikey';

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
	code?: 'invalid_key' | 'quota' | 'empty' | 'network' | 'unauthorized' | 'error';
	error?: string;
}

function formatFriendlyError(res: GeminiCallResult, lang: Lang): string {
	if (res.code === 'invalid_key') {
		return lang === 'id'
			? 'API key tidak valid atau belum aktif. Cek lagi kunci dari Google AI Studio.'
			: 'API key is invalid or unauthorized. Double-check your key in Google AI Studio.';
	}
	if (res.code === 'quota') {
		return lang === 'id'
			? 'Kuota gratis Gemini sedang penuh sementara (429). Tunggu 1 menit lalu coba lagi.'
			: 'Free-tier Gemini quota temporarily reached (429). Wait a minute and retry.';
	}
	if (res.code === 'network') {
		return lang === 'id'
			? 'Gagal terhubung ke server Gemini. Periksa koneksi internetmu.'
			: 'Could not reach Google Gemini. Check your internet connection.';
	}
	return (
		res.error ||
		(lang === 'id'
			? 'Kutu AI gagal memproses permintaan. Coba lagi sebentar lagi.'
			: 'Kutu AI could not process the request. Please try again shortly.')
	);
}

function sanitizeEmDash(text: string): string {
	return text.replace(/\s*\u2014\s*/g, ', ').replace(/\u2014/g, '-');
}

async function callGemini(
	apiKey: string,
	prompt: string,
	options?: { json?: boolean; maxOutputTokens?: number }
): Promise<GeminiCallResult> {
	const cleanKey = apiKey.trim();
	if (!cleanKey) {
		return { ok: false, code: 'invalid_key', error: 'API key kosong.' };
	}

	try {
		const res = await fetch('/api/ai/gemini', {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify({
				apiKey: cleanKey,
				prompt,
				json: Boolean(options?.json),
				maxOutputTokens: options?.maxOutputTokens ?? 512
			})
		});

		const data = await res.json().catch(() => null);
		if (!res.ok || !data) {
			return {
				ok: false,
				code: res.status === 401 ? 'unauthorized' : 'error',
				error: data?.error ?? `HTTP ${res.status}`
			};
		}

		const result = data as GeminiCallResult;
		if (result.ok && typeof result.text === 'string') {
			result.text = sanitizeEmDash(result.text);
		}
		return result;
	} catch {
		return {
			ok: false,
			code: 'network',
			error: 'Koneksi ke server terputus.'
		};
	}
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

	const res = await callGemini(cleanKey, 'Reply with the single word READY.', {
		maxOutputTokens: 64
	});

	if (!res.ok) {
		return {
			ok: false,
			message: formatFriendlyError(res, lang)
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
}): Promise<{ ok: boolean; coherent: boolean; feedback: string; error?: string }> {
	const languageLabel =
		params.lang === 'id'
			? 'Bahasa Indonesia yang santai, hangat, dan suportif (tanpa emoji dan tanpa tanda em-dash)'
			: 'natural encouraging English (no emojis, never use em-dashes)';

	const prompt = [
		`You are Kutu AI, a friendly reading journal companion for the app Kutubuku.`,
		`A reader logged ${params.pagesRead} pages (pages ${params.startPage} to ${params.endPage}) of "${params.bookTitle}" by ${params.bookAuthor || 'Unknown Author'}.`,
		`Their reading takeaway note is: """${params.note.trim()}"""`,
		`Evaluate whether this note looks like a genuine reading takeaway/thought (even brief or personal) versus obvious spam/keyboard mashing/unrelated filler.`,
		`Respond strictly as JSON with keys:`,
		`- "coherent": boolean (true if genuine takeaway, false if obvious spam/gibberish)`,
		`- "feedback": string (1-2 concise sentences in ${languageLabel}: if coherent, give a warm specific reflection on their takeaway; if not coherent, gently ask them to write one real thing they remember from the pages they read).`
	].join('\n');

	const res = await callGemini(params.apiKey, prompt, { json: true, maxOutputTokens: 512 });
	if (!res.ok || !res.text) {
		const errMsg = formatFriendlyError(res, params.lang);
		return {
			ok: false,
			coherent: true,
			feedback: errMsg,
			error: errMsg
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
			feedback: res.text.slice(0, 280)
		};
	}
}

export async function generateScheduleAdvice(params: {
	apiKey: string;
	books: {
		bookId?: string;
		title: string;
		remainingPages: number;
		targetPagesPerDay: number;
		daysPerWeek: number;
		targetFinishDate?: string;
		predictedFinishDate?: string;
	}[];
	lang: Lang;
}): Promise<{
	ok: boolean;
	summary: string;
	tips: string[];
	suggestedAdjustment?: { bookId: string; bookTitle: string; targetPagesPerDay: number } | null;
	error?: string;
}> {
	const languageLabel =
		params.lang === 'id'
			? 'Bahasa Indonesia yang ringkas, hangat, dan praktis (tanpa emoji dan tanpa tanda em-dash)'
			: 'concise, warm, actionable English (no emojis, never use em-dashes)';

	const bookLines = params.books
		.map(
			(b, i) =>
				`${i + 1}. [id:${b.bookId ?? ''}] "${b.title}" - ${b.remainingPages} pages left, target ${b.targetPagesPerDay} pages/session across ${b.daysPerWeek} days/week` +
				(b.targetFinishDate ? `, target finish ${b.targetFinishDate}` : '') +
				(b.predictedFinishDate ? `, predicted finish ${b.predictedFinishDate}` : ', no sessions logged yet')
		)
		.join('\n');

	const prompt = [
		`You are Kutu AI, a practical reading schedule coach for Kutubuku.`,
		`Here are the reader's active scheduled books:`,
		bookLines,
		`Give brief, realistic coaching to help them stay consistent without burning out.`,
		`Respond strictly as JSON with keys:`,
		`- "summary": string (1 crisp sentence summarizing their current schedule load in ${languageLabel})`,
		`- "tips": array of 3 short practical strings (each under 18 words, in ${languageLabel}, referencing their real book titles where helpful)`,
		`- "suggestedAdjustment": null OR object { "bookId": string (must match one of the [id:...] above), "bookTitle": string, "targetPagesPerDay": integer between 5 and 150 } ONLY if adjusting one book's daily target would noticeably help.`
	].join('\n');

	const res = await callGemini(params.apiKey, prompt, { json: true, maxOutputTokens: 640 });
	if (!res.ok || !res.text) {
		return {
			ok: false,
			summary: '',
			tips: [],
			suggestedAdjustment: null,
			error: formatFriendlyError(res, params.lang)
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
		let suggestedAdjustment: { bookId: string; bookTitle: string; targetPagesPerDay: number } | null = null;
		if (parsed.suggestedAdjustment && typeof parsed.suggestedAdjustment === 'object') {
			const adj = parsed.suggestedAdjustment as Record<string, unknown>;
			const matchedBook = params.books.find((b) => b.bookId && b.bookId === String(adj.bookId ?? '').trim());
			const pages = Math.round(Number(adj.targetPagesPerDay));
			if (matchedBook?.bookId && Number.isFinite(pages) && pages >= 5 && pages <= 150) {
				suggestedAdjustment = {
					bookId: matchedBook.bookId,
					bookTitle: matchedBook.title,
					targetPagesPerDay: pages
				};
			}
		}
		return { ok: true, summary, tips, suggestedAdjustment };
	} catch {
		return {
			ok: true,
			summary: res.text.slice(0, 260),
			tips: [],
			suggestedAdjustment: null
		};
	}
}

export interface DailyFocusInsight {
	headline: string;
	action: string;
	focusBookTitle?: string | null;
}

export async function generateDailyFocusInsight(params: {
	apiKey: string;
	userName: string;
	todayPagesRead: number;
	dailyTargetPages: number;
	streakDays: number;
	todayScheduled: { title: string; targetPages: number; status: string }[];
	readingBooks: { title: string; currentPage: number; totalPages: number }[];
	lang: Lang;
}): Promise<{ ok: boolean; insight?: DailyFocusInsight; error?: string }> {
	const languageLabel =
		params.lang === 'id'
			? 'Bahasa Indonesia yang hangat, singkat, dan memotivasi (tanpa emoji dan tanpa tanda em-dash)'
			: 'warm, concise, motivating English (no emojis, never use em-dashes)';

	const schedText =
		params.todayScheduled.length > 0
			? params.todayScheduled.map((s) => `"${s.title}" (${s.targetPages}p, ${s.status})`).join(', ')
			: 'None scheduled today';

	const booksText =
		params.readingBooks.length > 0
			? params.readingBooks
					.slice(0, 4)
					.map((b) => `"${b.title}" (${b.currentPage}/${b.totalPages}p)`)
					.join(', ')
			: 'No active books on shelf yet';

	const prompt = [
		`You are Kutu AI turning a reader's live database state into a 2-line daily focus card for Kutubuku.`,
		`Reader: ${params.userName}`,
		`Today progress: ${params.todayPagesRead}/${params.dailyTargetPages} pages`,
		`Current streak: ${params.streakDays} days`,
		`Scheduled today: ${schedText}`,
		`Active books: ${booksText}`,
		`Respond strictly as JSON with keys:`,
		`- "headline": string (max 10 words, crisp daily focus headline in ${languageLabel})`,
		`- "action": string (1 concrete practical sentence under 22 words in ${languageLabel} telling them the single best reading move right now)`,
		`- "focusBookTitle": string or null (exact title of the top book to focus on today if applicable)`
	].join('\n');

	const res = await callGemini(params.apiKey, prompt, { json: true, maxOutputTokens: 320 });
	if (!res.ok || !res.text) {
		return { ok: false, error: formatFriendlyError(res, params.lang) };
	}

	try {
		const cleaned = res.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
		const parsed = JSON.parse(cleaned);
		return {
			ok: true,
			insight: {
				headline: String(parsed.headline ?? '').trim() || (params.lang === 'id' ? 'Fokus Baca Hari Ini' : "Today's Reading Focus"),
				action: String(parsed.action ?? '').trim(),
				focusBookTitle: typeof parsed.focusBookTitle === 'string' && parsed.focusBookTitle.trim() ? parsed.focusBookTitle.trim() : null
			}
		};
	} catch {
		return {
			ok: true,
			insight: {
				headline: params.lang === 'id' ? 'Fokus Baca Hari Ini' : "Today's Reading Focus",
				action: res.text.slice(0, 180),
				focusBookTitle: null
			}
		};
	}
}

export interface ReadingHabitInsight {
	personaTitle: string;
	summary: string;
	strength: string;
	nextMilestone: string;
}

export async function generateReadingHabitInsight(params: {
	apiKey: string;
	userName: string;
	streakDays: number;
	longestStreak: number;
	totalXp: number;
	currentLevel: number;
	totalPagesRead: number;
	completedBooks: number;
	targetBooks: number;
	targetPages: number;
	topGenres: string[];
	lang: Lang;
}): Promise<{ ok: boolean; insight?: ReadingHabitInsight; error?: string }> {
	const languageLabel =
		params.lang === 'id'
			? 'Bahasa Indonesia yang personal, ringkas, dan suportif (tanpa emoji dan tanpa tanda em-dash)'
			: 'personal, concise, encouraging English (no emojis, never use em-dashes)';

	const prompt = [
		`You are Kutu AI turning a reader's database statistics into a compact personal habit-insight widget on their Kutubuku profile.`,
		`Stats: name=${params.userName}, streak=${params.streakDays}d (record ${params.longestStreak}d), level=${params.currentLevel} (${params.totalXp} XP), pagesReadThisYear=${params.totalPagesRead}/${params.targetPages}, finishedBooks=${params.completedBooks}/${params.targetBooks}, topGenres=${params.topGenres.join(', ') || 'General'}.`,
		`Respond strictly as JSON with keys:`,
		`- "personaTitle": string (2-4 words creative reader archetype in ${languageLabel}, e.g. "Penjelajah Konsisten")`,
		`- "summary": string (1 crisp sentence summarizing their real progress in ${languageLabel})`,
		`- "strength": string (short phrase under 12 words highlighting their best habit metric in ${languageLabel})`,
		`- "nextMilestone": string (short actionable goal under 14 words for their next step in ${languageLabel})`
	].join('\n');

	const res = await callGemini(params.apiKey, prompt, { json: true, maxOutputTokens: 380 });
	if (!res.ok || !res.text) {
		return { ok: false, error: formatFriendlyError(res, params.lang) };
	}

	try {
		const cleaned = res.text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
		const parsed = JSON.parse(cleaned);
		return {
			ok: true,
			insight: {
				personaTitle: String(parsed.personaTitle ?? '').trim() || (params.lang === 'id' ? 'Pembaca Aktif' : 'Active Reader'),
				summary: String(parsed.summary ?? '').trim(),
				strength: String(parsed.strength ?? '').trim(),
				nextMilestone: String(parsed.nextMilestone ?? '').trim()
			}
		};
	} catch {
		return {
			ok: true,
			insight: {
				personaTitle: params.lang === 'id' ? 'Pembaca Aktif' : 'Active Reader',
				summary: res.text.slice(0, 180),
				strength: '',
				nextMilestone: ''
			}
		};
	}
}

export interface KutuChatTurn {
	role: 'user' | 'assistant';
	text: string;
}

export async function chatWithKutuAi(params: {
	apiKey: string;
	userName: string;
	streakDays: number;
	totalXp: number;
	currentLevel: number;
	challengeSummary: string;
	booksSummary: string;
	history: KutuChatTurn[];
	message: string;
	lang: Lang;
}): Promise<{ ok: boolean; reply?: string; error?: string }> {
	const languageLabel =
		params.lang === 'id'
			? 'Bahasa Indonesia yang ramah, ringkas, dan praktis (tanpa emoji dan tanpa tanda em-dash)'
			: 'friendly, concise, practical English (no emojis, never use em-dashes)';

	const recentTurns = params.history
		.slice(-6)
		.map((m) => `${m.role === 'user' ? 'User' : 'Kutu AI'}: ${m.text}`)
		.join('\n');

	const prompt = [
		`You are Kutu AI, a warm and practical reading coach inside the Kutubuku web app.`,
		`Always answer in ${languageLabel}. Keep replies concise (2-5 short sentences or a tight bullet list). Never invent books the user does not own unless they explicitly ask for new book recommendations.`,
		``,
		`Reader live database context:`,
		`- Name: ${params.userName}`,
		`- Level ${params.currentLevel} (${params.totalXp} XP), current streak: ${params.streakDays} days`,
		`- Annual Challenge: ${params.challengeSummary}`,
		`- Books on shelf: ${params.booksSummary || 'None yet'}`,
		recentTurns ? `\nRecent conversation:\n${recentTurns}` : '',
		`\nUser: ${params.message.trim()}`,
		`Kutu AI:`
	]
		.filter(Boolean)
		.join('\n');

	const res = await callGemini(params.apiKey, prompt, { json: false, maxOutputTokens: 700 });
	if (!res.ok || !res.text) {
		return { ok: false, error: formatFriendlyError(res, params.lang) };
	}

	return { ok: true, reply: res.text };
}

export function readAiCache<T>(cacheKey: string): T | null {
	if (typeof window === 'undefined') return null;
	try {
		const raw = window.sessionStorage.getItem(cacheKey);
		if (!raw) return null;
		return JSON.parse(raw) as T;
	} catch {
		return null;
	}
}

export function writeAiCache<T>(cacheKey: string, value: T): void {
	if (typeof window === 'undefined') return;
	try {
		window.sessionStorage.setItem(cacheKey, JSON.stringify(value));
	} catch {
		// ignore quota errors
	}
}
