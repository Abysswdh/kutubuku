import { fail, redirect } from '@sveltejs/kit';
import { t } from '$lib/i18n';
import {
	authenticateManualUser,
	createSessionCookie,
	isGoogleAuthConfigured,
	MAX_PASSWORD_LENGTH,
	registerManualUser
} from '$lib/server/auth';
import type { Actions, PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ url }) => {
	return {
		googleEnabled: isGoogleAuthConfigured(),
		oauthError: url.searchParams.get('error'),
		initialMode: url.searchParams.get('mode') === 'login' ? ('login' as const) : ('register' as const)
	};
};

export const actions: Actions = {
	register: async ({ request, cookies, url, locals }) => {
		const lang = locals.lang;
		const data = await request.formData();
		const userName = String(data.get('userName') ?? '').trim();
		const userEmail = String(data.get('userEmail') ?? '').trim();
		const password = String(data.get('password') ?? '');

		if (userName.length < 2 || userName.length > 100) {
			return fail(400, {
				mode: 'register' as const,
				userName,
				userEmail,
				error: t(
					lang,
					'Nama pengguna harus antara 2 hingga 100 karakter.',
					'Username must be between 2 and 100 characters.'
				)
			});
		}
		const isValidEmail =
			userEmail.length >= 3 &&
			userEmail.length <= 100 &&
			!/\s/.test(userEmail) &&
			!/^@|@$/.test(userEmail) &&
			(userEmail.includes('@') || userEmail.includes('.'));

		if (!isValidEmail) {
			return fail(400, {
				mode: 'register' as const,
				userName,
				userEmail,
				error: t(
					lang,
					'Masukkan email yang valid (mis. kamu@gmail.com atau nama@kutubuku.dev).',
					'Please enter a valid email (e.g. you@gmail.com or name@kutubuku.dev).'
				)
			});
		}
		if (password.length < 6 || password.length > MAX_PASSWORD_LENGTH) {
			return fail(400, {
				mode: 'register' as const,
				userName,
				userEmail,
				error: t(
					lang,
					`Kata sandi harus antara 6 hingga ${MAX_PASSWORD_LENGTH} karakter.`,
					`Password must be between 6 and ${MAX_PASSWORD_LENGTH} characters.`
				)
			});
		}

		let result;
		try {
			result = await registerManualUser({ userName, userEmail, password });
		} catch (err) {
			console.error('[kutubuku/auth] Register failed:', err);
			return fail(500, {
				mode: 'register' as const,
				userName,
				userEmail,
				error: t(
					lang,
					'Terjadi gangguan saat membuat akun. Coba lagi sebentar.',
					'Could not create account right now. Please try again.'
				)
			});
		}

		if (result.error || !result.user) {
			const localized =
				result.error === 'An account with this email already exists.'
					? t(
							lang,
							'Email ini sudah terdaftar. Silakan masuk saja.',
							'An account with this email already exists.'
						)
					: t(lang, 'Gagal membuat akun.', result.error ?? 'Could not create account.');
			return fail(400, {
				mode: 'register' as const,
				userName,
				userEmail,
				error: localized
			});
		}

		createSessionCookie(cookies, result.user.userId, url.protocol === 'https:');
		redirect(303, '/onboarding');
	},

	login: async ({ request, cookies, url, locals }) => {
		const lang = locals.lang;
		const data = await request.formData();
		const userEmail = String(data.get('userEmail') ?? '').trim();
		const password = String(data.get('password') ?? '');

		if (!userEmail || !password || userEmail.length > 100 || password.length > MAX_PASSWORD_LENGTH) {
			return fail(400, {
				mode: 'login' as const,
				userEmail,
				error: t(
					lang,
					'Masukkan email dan kata sandi yang valid.',
					'Please enter your email and password.'
				)
			});
		}

		let result;
		try {
			result = await authenticateManualUser(userEmail, password);
		} catch (err) {
			console.error('[kutubuku/auth] Login failed:', err);
			return fail(500, {
				mode: 'login' as const,
				userEmail,
				error: t(
					lang,
					'Gagal masuk saat ini. Coba lagi sebentar.',
					'Could not sign in right now. Please try again.'
				)
			});
		}

		if (result.error || !result.user) {
			const localized = result.error?.includes('Google Sign-In')
				? t(
						lang,
						'Akun ini terdaftar lewat Google. Gunakan tombol "Lanjutkan dengan Google".',
						'This account uses Google Sign-In. Click "Continue with Google" instead.'
					)
				: t(lang, 'Email atau kata sandi salah.', 'Invalid email or password.');
			return fail(400, {
				mode: 'login' as const,
				userEmail,
				error: localized
			});
		}

		createSessionCookie(cookies, result.user.userId, url.protocol === 'https:');
		redirect(
			303,
			result.user.role === 'admin' ? '/admin' : result.user.onboarded ? '/' : '/onboarding'
		);
	}
};
