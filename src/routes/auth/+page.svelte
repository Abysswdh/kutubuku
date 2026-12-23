<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import Icon from '$lib/components/Icon.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let mode = $state<'register' | 'login'>('register');
	let userName = $state('');
	let userEmail = $state('');
	let password = $state('');
	let submitting = $state(false);
	let errorMessage = $state<string | null>(null);
	let initialized = $state(false);

	let oauthErrorMessages = $derived<Record<string, string>>({
		google_not_configured: t(
			lang,
			'Masuk dengan Google sedang tidak tersedia. Silakan gunakan email dan kata sandi.',
			'Google Sign-In is currently unavailable. Please sign in with email and password.'
		),
		google_unverified: t(
			lang,
			'Email akun Google-mu belum terverifikasi.',
			'Your Google account email is not verified.'
		),
		google_email_conflict: t(
			lang,
			'Email ini sudah terdaftar menggunakan kata sandi. Silakan masuk dengan email & kata sandi.',
			'This email is registered with a password. Please sign in with email & password.'
		),
		google_failed: t(
			lang,
			'Masuk dengan Google gagal diselesaikan. Silakan coba lagi.',
			'Google Sign-In could not be completed. Please try again.'
		)
	});

	$effect(() => {
		if (!initialized) {
			mode = form?.mode ?? (data.initialMode === 'login' ? 'login' : 'register');
			if (form && 'userName' in form && typeof form.userName === 'string') {
				userName = form.userName;
			}
			if (form?.userEmail) {
				userEmail = form.userEmail;
			}
			if (form?.error) {
				errorMessage = form.error;
			} else if (data.oauthError) {
				errorMessage =
					oauthErrorMessages[data.oauthError] ??
					t(lang, 'Autentikasi gagal.', 'Authentication failed.');
			}
			initialized = true;
		}
	});

	function switchMode(next: 'register' | 'login') {
		if (mode === next) return;
		mode = next;
		errorMessage = null;
	}
</script>

<svelte:head>
	<title>
		{mode === 'register'
			? t(lang, 'Daftar | Kutubuku', 'Sign Up | Kutubuku')
			: t(lang, 'Masuk | Kutubuku', 'Sign In | Kutubuku')}
	</title>
</svelte:head>

<div class="space-y-5">
	<!-- Brand Header with clickable home link -->
	<div class="text-center space-y-2">
		<a href="/" aria-label="Kutubuku" class="inline-block rounded-xl">
			<img src="/brand/logo-full-teal.svg" alt="Kutubuku" class="mx-auto h-10 w-auto" />
		</a>
		<p class="text-xs font-semibold text-zinc-500 sm:text-sm">
			{t(
				lang,
				'Bangun kebiasaan baca harian dengan buku yang sudah kamu miliki.',
				'Build a daily reading streak with the books you already own.'
			)}
		</p>
	</div>

	<!-- Auth Card -->
	<section class="rounded-3xl border border-zinc-200/90 bg-white p-6 shadow-sm space-y-5">
		<!-- Mode Switcher -->
		<div class="grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-100 p-1 text-xs font-extrabold">
			<button
				type="button"
				onclick={() => switchMode('register')}
				class="rounded-lg py-2 transition {mode === 'register'
					? 'bg-white text-zinc-900 shadow-xs'
					: 'text-zinc-500 hover:text-zinc-700'}"
			>
				{t(lang, 'Buat Akun', 'Create Account')}
			</button>
			<button
				type="button"
				onclick={() => switchMode('login')}
				class="rounded-lg py-2 transition {mode === 'login'
					? 'bg-white text-zinc-900 shadow-xs'
					: 'text-zinc-500 hover:text-zinc-700'}"
			>
				{t(lang, 'Masuk', 'Sign In')}
			</button>
		</div>

		<!-- Google Fast-Track -->
		<div class="space-y-2">
			{#if data.googleEnabled}
				<a
					href="/auth/google"
					class="flex w-full items-center justify-center gap-2.5 rounded-xl border-2 border-zinc-200 bg-white px-4 py-2.5 text-sm font-extrabold text-zinc-800 transition hover:border-zinc-300 hover:bg-zinc-50 active:translate-y-px"
				>
					<svg class="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
						<path
							fill="#4285F4"
							d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
						/>
						<path
							fill="#34A853"
							d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
						/>
						<path
							fill="#FBBC05"
							d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
						/>
						<path
							fill="#EA4335"
							d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
						/>
					</svg>
					<span>{t(lang, 'Lanjut dengan Google', 'Continue with Google')}</span>
				</a>
			{:else}
				<button
					type="button"
					disabled
					class="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border-2 border-dashed border-zinc-200 bg-zinc-50 px-4 py-2.5 text-sm font-extrabold text-zinc-400"
				>
					<span>{t(lang, 'Lanjut dengan Google (belum aktif)', 'Continue with Google (unavailable)')}</span>
				</button>
			{/if}
		</div>

		<div class="flex items-center gap-3">
			<div class="h-px flex-1 bg-zinc-200"></div>
			<span class="text-[11px] font-extrabold tracking-wider text-zinc-400 uppercase">
				{t(lang, 'atau pakai email', 'or with email')}
			</span>
			<div class="h-px flex-1 bg-zinc-200"></div>
		</div>

		{#if errorMessage}
			<div class="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
				<Icon name="alert-triangle" class="h-4 w-4 shrink-0" />
				<span>{errorMessage}</span>
			</div>
		{/if}

		<!-- Manual Register / Login Form -->
		<form
			method="POST"
			action={mode === 'register' ? '?/register' : '?/login'}
			use:enhance={() => {
				submitting = true;
				errorMessage = null;
				return async ({ result, update }) => {
					try {
						if (result.type === 'failure') {
							const payload = result.data as { error?: string } | undefined;
							errorMessage =
								payload?.error ??
								t(lang, 'Terjadi kesalahan. Silakan coba lagi.', 'Something went wrong. Please try again.');
						} else if (result.type === 'error') {
							errorMessage = t(
								lang,
								'Gagal terhubung ke server. Coba lagi sebentar.',
								'Could not reach the server. Please try again.'
							);
						}
						await update({ reset: false });
					} finally {
						submitting = false;
					}
				};
			}}
			class="space-y-3.5"
		>
			{#if mode === 'register'}
				<label class="block space-y-1">
					<span class="text-xs font-extrabold text-zinc-700">
						{t(lang, 'Nama Pengguna', 'Username')}
					</span>
					<input
						type="text"
						name="userName"
						required
						minlength="2"
						maxlength="100"
						autocomplete="name"
						bind:value={userName}
						placeholder={t(lang, 'mis. Putra Adiwijaya', 'e.g. Putra Adiwijaya')}
						class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
					/>
				</label>
			{/if}

			<label class="block space-y-1">
				<span class="text-xs font-extrabold text-zinc-700">Email</span>
				<input
					type="text"
					inputmode="email"
					autocapitalize="none"
					spellcheck="false"
					name="userEmail"
					required
					minlength="3"
					maxlength="100"
					autocomplete="email"
					bind:value={userEmail}
					placeholder={t(lang, 'kamu@kutubuku.dev', 'you@kutubuku.dev')}
					class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
				/>
			</label>

			<label class="block space-y-1">
				<span class="text-xs font-extrabold text-zinc-700">
					{t(lang, 'Kata Sandi', 'Password')}
				</span>
				<input
					type="password"
					name="password"
					required
					minlength={mode === 'register' ? 6 : 1}
					maxlength="128"
					autocomplete={mode === 'register' ? 'new-password' : 'current-password'}
					bind:value={password}
					placeholder={mode === 'register'
						? t(lang, 'Minimal 6 karakter', 'At least 6 characters')
						: t(lang, 'Kata sandimu', 'Your password')}
					class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
				/>
			</label>

			<button
				type="submit"
				disabled={submitting}
				class="btn-tactile flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border-teal-900 bg-accent px-4 py-3 text-sm font-extrabold text-white hover:bg-accent-hover disabled:opacity-60"
			>
				{#if submitting}
					<span>
						{mode === 'register'
							? t(lang, 'Membuat akun...', 'Creating account...')
							: t(lang, 'Masuk...', 'Signing in...')}
					</span>
				{:else}
					<span>
						{mode === 'register'
							? t(lang, 'Mulai Perjalanan Baca', 'Start Reading Journey')
							: t(lang, 'Masuk', 'Sign In')}
					</span>
					<Icon name="arrow-right" class="h-4 w-4" />
				{/if}
			</button>
		</form>
	</section>

	<div class="text-center">
		<a
			href="/"
			class="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-500 transition hover:text-accent"
		>
			<Icon name="arrow-left" class="h-3.5 w-3.5" />
			<span>{t(lang, 'Kembali ke Beranda', 'Back to Home')}</span>
		</a>
	</div>
</div>
