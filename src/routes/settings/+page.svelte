<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { t, type Lang } from '$lib/i18n';
	import {
		GEMINI_STUDIO_URL,
		clearStoredGeminiKey,
		getStoredGeminiKey,
		saveStoredGeminiKey,
		testGeminiKey
	} from '$lib/ai/gemini';
	import Icon from '$lib/components/Icon.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let lang = $derived<Lang>(data.lang === 'en' ? 'en' : 'id');

	let userName = $state('');
	let timezone = $state('Asia/Jakarta');
	let maxConcurrentBooks = $state(3);
	let targetBooks = $state(12);
	let targetPages = $state(3600);
	let initialized = $state(false);

	let currentPassword = $state('');
	let newPassword = $state('');
	let confirmPassword = $state('');
	let savingPassword = $state(false);

	let savingProfile = $state(false);
	let savingLang = $state(false);
	let copiedProfileUrl = $state(false);
	let feedback = $state<string | null>(null);
	let errorMsg = $state<string | null>(null);
	let passwordFeedback = $state<string | null>(null);
	let passwordError = $state<string | null>(null);

	// Client-side BYOK Google Gemini key (localStorage only — never sent to DB)
	let geminiKey = $state('');
	let geminiConnected = $state(false);
	let showGeminiKey = $state(false);
	let showGeminiGuide = $state(false);
	let testingGemini = $state(false);
	let geminiFeedback = $state<{ ok: boolean; text: string } | null>(null);

	onMount(() => {
		const saved = getStoredGeminiKey();
		if (saved) {
			geminiKey = saved;
			geminiConnected = true;
		}
	});

	async function handleTestAndSaveGemini() {
		const trimmed = geminiKey.trim();
		if (!trimmed) {
			clearStoredGeminiKey();
			geminiConnected = false;
			geminiFeedback = {
				ok: true,
				text: t(lang, 'Gemini API key dihapus dari browser ini.', 'Gemini API key cleared from this browser.')
			};
			return;
		}
		testingGemini = true;
		geminiFeedback = null;
		try {
			const res = await testGeminiKey(trimmed, lang);
			geminiFeedback = { ok: res.ok, text: res.message };
			if (res.ok) {
				saveStoredGeminiKey(trimmed);
				geminiConnected = true;
			} else {
				geminiConnected = false;
			}
		} finally {
			testingGemini = false;
		}
	}

	function handleClearGemini() {
		clearStoredGeminiKey();
		geminiKey = '';
		geminiConnected = false;
		geminiFeedback = {
			ok: true,
			text: t(lang, 'Gemini API key dihapus dari browser ini.', 'Gemini API key cleared from this browser.')
		};
	}

	$effect(() => {
		if (!initialized) {
			userName = data.user.userName;
			timezone = data.user.timezone || 'Asia/Jakarta';
			maxConcurrentBooks = data.user.maxConcurrentBooks || 3;
			targetBooks = data.challenge.targetBooks || 12;
			targetPages = data.challenge.targetPages || 3600;
			initialized = true;
		}
	});

	async function switchLanguage(nextLang: Lang) {
		if (savingLang || lang === nextLang) return;
		savingLang = true;
		feedback = null;
		errorMsg = null;
		try {
			const res = await fetch('/api/settings', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ lang: nextLang })
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				errorMsg = json.error ?? t(lang, 'Gagal mengganti bahasa.', 'Failed to switch language.');
				return;
			}
			document.documentElement.lang = nextLang;
			await invalidateAll();
			feedback = nextLang === 'en' ? 'Language switched to English.' : 'Bahasa diubah ke Indonesia.';
		} catch {
			errorMsg = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			savingLang = false;
		}
	}

	function detectTimezone() {
		try {
			const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
			if (detected) timezone = detected;
		} catch {
			// keep current value
		}
	}

	async function handleSaveSettings(e: SubmitEvent) {
		e.preventDefault();
		savingProfile = true;
		feedback = null;
		errorMsg = null;
		try {
			const res = await fetch('/api/settings', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					userName: userName.trim(),
					timezone: timezone.trim(),
					maxConcurrentBooks: Number(maxConcurrentBooks),
					targetBooks: Number(targetBooks),
					targetPages: Number(targetPages)
				})
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				errorMsg = json.error ?? t(lang, 'Gagal menyimpan pengaturan.', 'Failed to save settings.');
				return;
			}
			await invalidateAll();
			feedback = t(lang, 'Pengaturan berhasil disimpan.', 'Settings saved.');
		} catch {
			errorMsg = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			savingProfile = false;
		}
	}

	async function handleChangePassword(e: SubmitEvent) {
		e.preventDefault();
		passwordFeedback = null;
		passwordError = null;

		if (newPassword.length < 6) {
			passwordError = t(lang, 'Kata sandi baru minimal 6 karakter.', 'New password must be at least 6 characters.');
			return;
		}
		if (newPassword !== confirmPassword) {
			passwordError = t(lang, 'Konfirmasi kata sandi tidak cocok.', 'New passwords do not match.');
			return;
		}

		savingPassword = true;
		try {
			const res = await fetch('/api/settings', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ currentPassword, newPassword })
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				passwordError = json.error ?? t(lang, 'Gagal mengubah kata sandi.', 'Failed to change password.');
				return;
			}
			currentPassword = '';
			newPassword = '';
			confirmPassword = '';
			passwordFeedback = t(lang, 'Kata sandi berhasil diperbarui.', 'Password updated.');
		} catch {
			passwordError = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			savingPassword = false;
		}
	}

	async function copyPublicProfileLink() {
		const shareUrl = `${window.location.origin}/u/${data.user.userId}`;
		try {
			await navigator.clipboard.writeText(shareUrl);
			copiedProfileUrl = true;
			setTimeout(() => (copiedProfileUrl = false), 2500);
		} catch {
			window.open(shareUrl, '_blank');
		}
	}
</script>

<svelte:head>
	<title>{t(lang, 'Pengaturan — Kutubuku', 'Settings — Kutubuku')}</title>
</svelte:head>

<div class="space-y-6">
	<div>
		<h1 class="text-xl font-extrabold tracking-tight text-zinc-900">
			{t(lang, 'Pengaturan', 'Settings')}
		</h1>
		<p class="text-xs font-medium text-zinc-500">
			{t(lang, 'Atur bahasa, target baca, keamanan, dan preferensi akunmu.', 'Manage language, reading targets, security, and account preferences.')}
		</p>
	</div>

	{#if feedback}
		<div class="flex items-center gap-2 rounded-xl border border-accent/30 bg-accent-subtle px-4 py-2.5 text-xs font-bold text-accent-text">
			<Icon name="check-circle" class="h-4 w-4 shrink-0 text-accent" />
			<span>{feedback}</span>
		</div>
	{/if}
	{#if errorMsg}
		<div class="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-700">
			<Icon name="alert-triangle" class="h-4 w-4 shrink-0 text-red-600" />
			<span>{errorMsg}</span>
		</div>
	{/if}

	<!-- 1. Language -->
	<section class="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs space-y-3.5">
		<div class="flex items-center gap-2.5">
			<span class="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-subtle text-accent">
				<Icon name="globe" class="h-4 w-4" />
			</span>
			<div>
				<h2 class="text-sm font-extrabold text-zinc-900">
					{t(lang, 'Bahasa Aplikasi', 'App Language')}
				</h2>
				<p class="text-xs font-medium text-zinc-400">
					{t(lang, 'Pilih bahasa tampilan untuk seluruh halaman Kutubuku.', 'Choose display language across Kutubuku.')}
				</p>
			</div>
		</div>

		<div class="grid grid-cols-2 gap-2">
			<button
				type="button"
				disabled={savingLang}
				onclick={() => switchLanguage('id')}
				class="flex items-center justify-center gap-2 rounded-xl border-2 py-2.5 text-xs font-extrabold transition {lang === 'id'
					? 'border-accent bg-accent-subtle text-accent-text'
					: 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300'}"
			>
				<span class="rounded bg-zinc-900/10 px-1.5 py-0.5 text-[10px] font-black">ID</span>
				<span>Bahasa Indonesia</span>
			</button>
			<button
				type="button"
				disabled={savingLang}
				onclick={() => switchLanguage('en')}
				class="flex items-center justify-center gap-2 rounded-xl border-2 py-2.5 text-xs font-extrabold transition {lang === 'en'
					? 'border-accent bg-accent-subtle text-accent-text'
					: 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300'}"
			>
				<span class="rounded bg-zinc-900/10 px-1.5 py-0.5 text-[10px] font-black">EN</span>
				<span>English</span>
			</button>
		</div>
	</section>

	<!-- 2. Profile & Reading Goals Form -->
	<form
		onsubmit={handleSaveSettings}
		class="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs space-y-4"
	>
		<div class="flex items-center gap-2.5">
			<span class="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-subtle text-accent">
				<Icon name="sliders" class="h-4 w-4" />
			</span>
			<h2 class="text-sm font-extrabold text-zinc-900">
				{t(lang, 'Profil & Target Baca', 'Profile & Reading Goals')}
			</h2>
		</div>

		<label class="block space-y-1">
			<span class="text-xs font-extrabold text-zinc-700">{t(lang, 'Nama Tampilan', 'Display Name')}</span>
			<input
				type="text"
				required
				minlength="2"
				maxlength="100"
				bind:value={userName}
				class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
			/>
		</label>

		<div class="space-y-1">
			<div class="flex items-center justify-between">
				<label for="settings-tz" class="text-xs font-extrabold text-zinc-700">
					{t(lang, 'Zona Waktu', 'Timezone')}
				</label>
				<button
					type="button"
					onclick={detectTimezone}
					class="text-[11px] font-extrabold text-accent hover:underline"
				>
					{t(lang, 'Deteksi otomatis', 'Auto-detect')}
				</button>
			</div>
			<input
				id="settings-tz"
				type="text"
				bind:value={timezone}
				class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
			/>
		</div>

		<div class="space-y-1.5">
			<span class="block text-xs font-extrabold text-zinc-700">
				{t(lang, 'Batas Buku Dibaca Bersamaan', 'Max Concurrent Books')}
			</span>
			<div class="grid grid-cols-5 gap-2">
				{#each [1, 2, 3, 4, 5] as count}
					<button
						type="button"
						onclick={() => (maxConcurrentBooks = count)}
						class="rounded-xl border-2 py-2 text-xs font-extrabold transition {maxConcurrentBooks === count
							? 'border-accent bg-accent-subtle text-accent-text'
							: 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300'}"
					>
						{count}
					</button>
				{/each}
			</div>
		</div>

		<div class="grid grid-cols-2 gap-3 pt-1">
			<label class="block space-y-1">
				<span class="text-xs font-extrabold text-zinc-700">
					{t(lang, `Target Buku ${data.currentYear}`, `${data.currentYear} Book Target`)}
				</span>
				<input
					type="number"
					min="1"
					max="365"
					required
					bind:value={targetBooks}
					class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 py-2 text-sm font-bold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
				/>
			</label>
			<label class="block space-y-1">
				<span class="text-xs font-extrabold text-zinc-700">
					{t(lang, `Target Halaman ${data.currentYear}`, `${data.currentYear} Page Target`)}
				</span>
				<input
					type="number"
					min="100"
					step="1"
					required
					bind:value={targetPages}
					class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 py-2 text-sm font-bold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
				/>
			</label>
		</div>

		<button
			type="submit"
			disabled={savingProfile}
			class="btn-tactile w-full rounded-2xl border-teal-900 bg-accent py-2.5 text-xs font-extrabold tracking-wider text-white uppercase shadow-xs hover:bg-accent-hover disabled:opacity-50"
		>
			{savingProfile
				? t(lang, 'Menyimpan...', 'Saving...')
				: t(lang, 'Simpan Perubahan', 'Save Changes')}
		</button>
	</form>

	<!-- 3. Kutu AI (Google Gemini BYOK — Browser localStorage Only) -->
	<section class="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs space-y-3.5">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="flex items-center gap-2.5">
				<span class="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-subtle text-accent">
					<Icon name="star" class="h-4 w-4" />
				</span>
				<div>
					<h2 class="text-sm font-extrabold text-zinc-900">
						{t(lang, 'Kutu AI (Google Gemini)', 'Kutu AI (Google Gemini)')}
					</h2>
					<p class="text-xs font-medium text-zinc-400">
						{t(lang, 'Aktifkan saran jadwal & tanggapan catatan baca dengan API key pribadimu.', 'Enable schedule coaching & reading note reflections with your own API key.')}
					</p>
				</div>
			</div>

			<span
				class="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[10px] font-extrabold uppercase {geminiConnected
					? 'bg-emerald-100 text-emerald-700'
					: 'bg-zinc-100 text-zinc-500'}"
			>
				{#if geminiConnected}
					<Icon name="check" class="h-3 w-3" strokeWidth={2.8} />
					<span>{t(lang, 'Aktif', 'Connected')}</span>
				{:else}
					<span>{t(lang, 'Belum diatur', 'Not set')}</span>
				{/if}
			</span>
		</div>

		<div class="space-y-2.5">
			<div class="flex gap-2">
				<input
					id="settings-gemini-key"
					type={showGeminiKey ? 'text' : 'password'}
					autocomplete="off"
					spellcheck="false"
					bind:value={geminiKey}
					oninput={() => {
						geminiFeedback = null;
					}}
					placeholder="AIzaSy..."
					class="min-w-0 flex-1 rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-mono font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
				/>
				<button
					type="button"
					onclick={() => (showGeminiKey = !showGeminiKey)}
					class="shrink-0 rounded-xl border-2 border-zinc-200 bg-white px-3 text-xs font-extrabold text-zinc-600 hover:bg-zinc-50"
				>
					{showGeminiKey ? t(lang, 'Sembunyikan', 'Hide') : t(lang, 'Lihat', 'Show')}
				</button>
			</div>

			<div class="flex flex-wrap items-center gap-2">
				<button
					type="button"
					disabled={testingGemini || geminiKey.trim().length < 10}
					onclick={handleTestAndSaveGemini}
					class="inline-flex items-center gap-1.5 rounded-xl border-2 border-accent bg-accent-subtle px-3.5 py-2 text-xs font-extrabold text-accent-text transition hover:bg-teal-100 disabled:opacity-45"
				>
					<Icon name="zap" class="h-3.5 w-3.5" />
					<span>
						{testingGemini
							? t(lang, 'Menguji koneksi...', 'Testing key...')
							: t(lang, 'Tes & Simpan Key', 'Test & Save Key')}
					</span>
				</button>

				{#if geminiKey.trim() || geminiConnected}
					<button
						type="button"
						onclick={handleClearGemini}
						class="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-bold text-zinc-500 hover:text-red-600"
					>
						<Icon name="trash" class="h-3.5 w-3.5" />
						<span>{t(lang, 'Hapus Key', 'Remove Key')}</span>
					</button>
				{/if}

				<button
					type="button"
					onclick={() => (showGeminiGuide = !showGeminiGuide)}
					class="ml-auto text-xs font-extrabold text-accent hover:underline"
				>
					{showGeminiGuide
						? t(lang, 'Tutup panduan', 'Hide guide')
						: t(lang, 'Cara dapat key gratis?', 'How to get a free key?')}
				</button>
			</div>

			{#if geminiFeedback}
				<div
					class="flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold {geminiFeedback.ok
						? 'border-emerald-200 bg-emerald-50 text-emerald-800'
						: 'border-red-200 bg-red-50 text-red-700'}"
				>
					<Icon name={geminiFeedback.ok ? 'check-circle' : 'alert-triangle'} class="h-4 w-4 shrink-0" />
					<span>{geminiFeedback.text}</span>
				</div>
			{/if}

			{#if showGeminiGuide}
				<div class="rounded-xl border border-teal-200/80 bg-teal-50/50 p-3.5 text-xs space-y-2">
					<ol class="list-decimal list-inside space-y-1 font-semibold text-zinc-700">
						<li>{t(lang, 'Buka Google AI Studio dan login dengan akun Google biasa.', 'Open Google AI Studio and sign in with any Google account.')}</li>
						<li>{t(lang, 'Klik "Create API key" lalu salin kodenya (AIza...).', 'Click "Create API key" and copy the key (AIza...).')}</li>
						<li>{t(lang, 'Tempel di kotak di atas lalu klik "Tes & Simpan Key".', 'Paste it above and click "Test & Save Key".')}</li>
					</ol>
					<a
						href={GEMINI_STUDIO_URL}
						target="_blank"
						rel="noopener noreferrer"
						class="inline-flex items-center gap-1 font-extrabold text-accent hover:underline"
					>
						<span>{t(lang, 'Buka Google AI Studio', 'Open Google AI Studio')}</span>
						<Icon name="arrow-right" class="h-3.5 w-3.5" />
					</a>
				</div>
			{/if}

			<p class="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400">
				<Icon name="lock" class="h-3.5 w-3.5 shrink-0" />
				<span>
					{t(
						lang,
						'Tersimpan lokal di browser ini saja (localStorage) — tidak dikirim ke database Kutubuku.',
						'Stored locally in this browser only (localStorage) — never stored in the Kutubuku database.'
					)}
				</span>
			</p>
		</div>
	</section>

	<!-- 4. Security & Password -->
	<section class="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs space-y-3.5">
		<div class="flex items-center gap-2.5">
			<span class="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-subtle text-accent">
				<Icon name="lock" class="h-4 w-4" />
			</span>
			<div>
				<h2 class="text-sm font-extrabold text-zinc-900">
					{t(lang, 'Keamanan & Kata Sandi', 'Security & Password')}
				</h2>
				<p class="text-xs font-medium text-zinc-400">
					{data.authMethod === 'google'
						? t(lang, 'Akun ini terhubung melalui Google Sign-In.', 'This account signs in securely with Google.')
						: t(lang, 'Perbarui kata sandi masuk untuk menjaga keamanan akunmu.', 'Update your sign-in password to keep your account secure.')}
				</p>
			</div>
		</div>

		{#if data.authMethod === 'google'}
			<div class="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-xs">
				<span class="font-bold text-zinc-700">Google OAuth</span>
				<span class="inline-flex items-center gap-1 rounded-md bg-accent-subtle px-2 py-0.5 text-[10px] font-extrabold text-accent-text uppercase">
					<Icon name="check" class="h-3 w-3" />
					{t(lang, 'Terhubung', 'Connected')}
				</span>
			</div>
		{:else}
			<form onsubmit={handleChangePassword} class="space-y-3">
				{#if passwordFeedback}
					<div class="flex items-center gap-2 rounded-xl border border-accent/30 bg-accent-subtle px-3.5 py-2 text-xs font-bold text-accent-text">
						<Icon name="check-circle" class="h-4 w-4 shrink-0 text-accent" />
						<span>{passwordFeedback}</span>
					</div>
				{/if}
				{#if passwordError}
					<div class="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-bold text-red-700">
						<Icon name="alert-triangle" class="h-4 w-4 shrink-0 text-red-600" />
						<span>{passwordError}</span>
					</div>
				{/if}

				<label class="block space-y-1">
					<span class="text-[11px] font-bold text-zinc-600">{t(lang, 'Kata Sandi Saat Ini', 'Current Password')}</span>
					<input
						type="password"
						required
						autocomplete="current-password"
						bind:value={currentPassword}
						placeholder={t(lang, 'Kata sandi saat ini', 'Current password')}
						class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
					/>
				</label>
				<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
					<label class="block space-y-1">
						<span class="text-[11px] font-bold text-zinc-600">{t(lang, 'Kata Sandi Baru', 'New Password')}</span>
						<input
							type="password"
							required
							minlength="6"
							maxlength="128"
							autocomplete="new-password"
							bind:value={newPassword}
							placeholder={t(lang, 'Minimal 6 karakter', 'Min. 6 characters')}
							class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
						/>
					</label>
					<label class="block space-y-1">
						<span class="text-[11px] font-bold text-zinc-600">{t(lang, 'Ulangi Kata Sandi Baru', 'Confirm New Password')}</span>
						<input
							type="password"
							required
							minlength="6"
							maxlength="128"
							autocomplete="new-password"
							bind:value={confirmPassword}
							placeholder={t(lang, 'Ulangi kata sandi baru', 'Confirm new password')}
							class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
						/>
					</label>
				</div>
				<button
					type="submit"
					disabled={savingPassword}
					class="rounded-xl border-2 border-zinc-200 bg-white px-4 py-2 text-xs font-extrabold text-zinc-700 transition hover:border-accent hover:text-accent disabled:opacity-50"
				>
					{savingPassword
						? t(lang, 'Memperbarui...', 'Updating...')
						: t(lang, 'Ubah Kata Sandi', 'Update Password')}
				</button>
			</form>
		{/if}
	</section>

	<!-- 4. Account Details & Session -->
	<section class="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div class="min-w-0 space-y-1">
				<div class="flex flex-wrap items-center gap-1.5">
					<span class="rounded-md bg-accent-subtle px-2 py-0.5 text-[10px] font-bold text-accent-text uppercase">
						{data.authMethod}
					</span>
					<span class="text-[11px] font-bold text-zinc-400">{data.user.userId}</span>
				</div>
				<div class="truncate text-xs font-extrabold text-zinc-900">{data.user.userEmail}</div>
				<div class="flex flex-wrap items-center gap-3 pt-0.5">
					<a href="/u/{data.user.userId}" class="inline-flex items-center gap-1 text-xs font-bold text-accent hover:underline">
						<span>{t(lang, 'Kartu Profil Publik', 'Public Profile Card')}</span>
						<Icon name="arrow-right" class="h-3.5 w-3.5" />
					</a>
					<button
						type="button"
						onclick={copyPublicProfileLink}
						class="inline-flex items-center gap-1 text-xs font-bold text-zinc-500 hover:text-zinc-800"
					>
						<Icon name={copiedProfileUrl ? 'check' : 'copy'} class="h-3.5 w-3.5" />
						<span>{copiedProfileUrl ? t(lang, 'Tautan Disalin', 'Copied') : t(lang, 'Salin Tautan', 'Copy Link')}</span>
					</button>
				</div>
			</div>

			<form method="POST" action="/auth/logout">
				<button
					type="submit"
					class="inline-flex items-center gap-1.5 rounded-xl border-2 border-red-200 bg-red-50 px-3.5 py-2 text-xs font-extrabold text-red-600 transition hover:bg-red-100"
				>
					<Icon name="log-out" class="h-3.5 w-3.5" />
					<span>{t(lang, 'Keluar', 'Sign Out')}</span>
				</button>
			</form>
		</div>
	</section>
</div>
