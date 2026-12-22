import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

const PREFERRED_MODELS = [
	'gemini-3.5-flash-lite',
	'gemini-flash-lite-latest',
	'gemini-flash-latest',
	'gemini-2.5-flash-lite',
	'gemini-2.5-flash'
] as const;

const EXCLUDED_MODEL_TOKENS = [
	'embedding',
	'imagen',
	'veo',
	'tts',
	'audio',
	'image',
	'live',
	'robotics',
	'computer-use',
	'aqa',
	'gemma'
];

interface GeminiPart {
	text?: string;
	thought?: boolean;
}

interface DiscoveredModel {
	name?: string;
	supportedGenerationMethods?: string[];
}

async function discoverFlashModels(apiKey: string, alreadyTried: Set<string>): Promise<string[]> {
	try {
		const res = await fetch('https://generativelanguage.googleapis.com/v1beta/models?pageSize=100', {
			headers: { 'x-goog-api-key': apiKey }
		});
		if (!res.ok) return [];
		const data = await res.json().catch(() => null);
		const models: DiscoveredModel[] = Array.isArray(data?.models) ? data.models : [];

		const candidates = models
			.filter((m) => Array.isArray(m.supportedGenerationMethods) && m.supportedGenerationMethods.includes('generateContent'))
			.map((m) => String(m.name ?? '').replace(/^models\//, '').trim())
			.filter((id) => {
				if (!id || alreadyTried.has(id)) return false;
				const lower = id.toLowerCase();
				if (!lower.startsWith('gemini-')) return false;
				if (EXCLUDED_MODEL_TOKENS.some((tok) => lower.includes(tok))) return false;
				return true;
			});

		// Prefer flash-lite, then flash, newest version numbers first
		candidates.sort((a, b) => {
			const score = (name: string) => {
				const l = name.toLowerCase();
				let s = 0;
				if (l.includes('flash-lite')) s += 30;
				else if (l.includes('flash')) s += 20;
				if (l.includes('latest')) s += 5;
				if (l.includes('preview') || l.includes('exp')) s -= 3;
				const ver = l.match(/gemini-(\d+(?:\.\d+)?)/);
				if (ver) s += parseFloat(ver[1]) * 10;
				return s;
			};
			return score(b) - score(a);
		});

		return candidates.slice(0, 3);
	} catch {
		return [];
	}
}

async function tryModel(
	model: string,
	apiKey: string,
	prompt: string,
	wantJson: boolean,
	maxOutputTokens: number
): Promise<
	| { ok: true; text: string; model: string }
	| { ok: false; code: 'invalid_key' | 'quota' | 'empty' | 'network' | 'not_found' | 'error'; status: number; error: string }
> {
	const generationConfig: Record<string, unknown> = {
		temperature: 0.4,
		maxOutputTokens: Math.max(maxOutputTokens, wantJson ? 1024 : 256)
	};
	if (wantJson) {
		generationConfig.responseMimeType = 'application/json';
	}
	// Only Gemini 2.5 models use thinkingBudget (Gemini 3.x uses thinkingLevel)
	if (model.startsWith('gemini-2.5')) {
		generationConfig.thinkingConfig = { thinkingBudget: 0 };
	}

	try {
		const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
		const res = await fetch(endpoint, {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json',
				'x-goog-api-key': apiKey
			},
			body: JSON.stringify({
				contents: [{ role: 'user', parts: [{ text: prompt }] }],
				generationConfig
			})
		});

		if (!res.ok) {
			const errBody = await res.json().catch(() => null);
			const apiMsg = String(errBody?.error?.message ?? '').trim();
			const lowerMsg = apiMsg.toLowerCase();

			const isInvalidKey =
				res.status === 401 ||
				res.status === 403 ||
				lowerMsg.includes('api key not valid') ||
				lowerMsg.includes('api_key_invalid');

			if (isInvalidKey) {
				return {
					ok: false,
					code: 'invalid_key',
					status: res.status,
					error: apiMsg || 'API key tidak valid atau belum aktif.'
				};
			}

			if (res.status === 429) {
				return {
					ok: false,
					code: 'quota',
					status: 429,
					error: apiMsg || 'Kuota gratis Gemini sedang penuh sementara.'
				};
			}

			if (res.status === 404 || lowerMsg.includes('no longer available') || lowerMsg.includes('not found')) {
				return {
					ok: false,
					code: 'not_found',
					status: res.status,
					error: apiMsg || `Model ${model} tidak tersedia.`
				};
			}

			return {
				ok: false,
				code: 'error',
				status: res.status,
				error: apiMsg || `HTTP ${res.status}`
			};
		}

		const data = await res.json();
		const parts: GeminiPart[] = data?.candidates?.[0]?.content?.parts ?? [];
		const text = parts
			.filter((p) => !p.thought && typeof p.text === 'string')
			.map((p) => p.text ?? '')
			.join('')
			.trim();

		if (!text) {
			return {
				ok: false,
				code: 'empty',
				status: res.status,
				error: `Respons dari ${model} kosong.`
			};
		}

		return { ok: true, text, model };
	} catch {
		return {
			ok: false,
			code: 'network',
			status: 502,
			error: 'Gagal terhubung ke server Google Gemini. Periksa koneksi internet.'
		};
	}
}

export const POST: RequestHandler = async ({ request, locals }) => {
	if (!locals.user?.userId) {
		return json({ ok: false, code: 'unauthorized', error: 'Unauthorized' }, { status: 401 });
	}
	if (locals.user.role === 'admin') {
		return json({ ok: false, code: 'forbidden', error: 'Forbidden' }, { status: 403 });
	}

	let body: Record<string, unknown>;
	try {
		body = await request.json();
	} catch {
		return json({ ok: false, code: 'bad_request', error: 'Invalid JSON payload.' }, { status: 400 });
	}

	const apiKey = String(body.apiKey ?? '').trim();
	const prompt = String(body.prompt ?? '').trim();
	const wantJson = Boolean(body.json);
	const rawMax = Number(body.maxOutputTokens ?? 1024);
	const maxOutputTokens = Number.isFinite(rawMax)
		? Math.max(128, Math.min(2048, Math.round(rawMax)))
		: 1024;

	if (apiKey.length < 15 || apiKey.length > 256) {
		return json(
			{
				ok: false,
				code: 'invalid_key',
				error: 'Format Gemini API key tidak valid. Pastikan menyalin seluruh kunci (AIza...).'
			},
			{ status: 400 }
		);
	}

	if (!prompt || prompt.length > 8000) {
		return json({ ok: false, code: 'bad_request', error: 'Prompt tidak valid.' }, { status: 400 });
	}

	const tried = new Set<string>();
	const tracker: {
		quotaError: { status: number; error: string } | null;
		lastError: string;
		lastCode: 'invalid_key' | 'quota' | 'empty' | 'network' | 'error';
		lastStatus: number;
	} = {
		quotaError: null,
		lastError: 'Tidak dapat terhubung ke Google Gemini API.',
		lastCode: 'error',
		lastStatus: 502
	};

	const runBatch = async (models: readonly string[]) => {
		for (const model of models) {
			if (tried.has(model)) continue;
			tried.add(model);

			const result = await tryModel(model, apiKey, prompt, wantJson, maxOutputTokens);
			if (result.ok) {
				return result;
			}

			if (result.code === 'invalid_key') {
				return result;
			}

			if (result.code === 'quota') {
				tracker.quotaError = { status: result.status, error: result.error };
			} else if (!tracker.quotaError) {
				tracker.lastCode = result.code === 'not_found' ? 'error' : result.code;
				tracker.lastStatus = result.status;
				tracker.lastError = result.error;
			}
		}
		return null;
	};

	const firstPass = await runBatch(PREFERRED_MODELS);
	if (firstPass?.ok) {
		return json({ ok: true, text: firstPass.text, model: firstPass.model });
	}
	if (firstPass && !firstPass.ok && firstPass.code === 'invalid_key') {
		return json({
			ok: false,
			code: 'invalid_key',
			status: firstPass.status,
			error: firstPass.error
		});
	}

	// Dynamic fallback: query live available models for this API key if preferred aliases changed
	const discovered = await discoverFlashModels(apiKey, tried);
	if (discovered.length > 0) {
		const secondPass = await runBatch(discovered);
		if (secondPass?.ok) {
			return json({ ok: true, text: secondPass.text, model: secondPass.model });
		}
	}

	if (tracker.quotaError) {
		return json({
			ok: false,
			code: 'quota',
			status: tracker.quotaError.status,
			error: tracker.quotaError.error
		});
	}

	return json({
		ok: false,
		code: tracker.lastCode,
		status: tracker.lastStatus,
		error: tracker.lastError
	});
};
