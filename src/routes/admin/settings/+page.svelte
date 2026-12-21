<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { t, type Lang } from '$lib/i18n';
	import Icon from '$lib/components/Icon.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let lang = $derived<Lang>(data.lang === 'en' ? 'en' : 'id');

	let userName = $state('');
	let timezone = $state('Asia/Jakarta');
	let adminDefaultTab = $state<'queue' | 'catalog' | 'users' | 'badges'>('queue');
	let initialized = $state(false);

	let currentPassword = $state('');
	let newPassword = $state('');
	let confirmPassword = $state('');
	let savingPassword = $state(false);

	let savingProfile = $state(false);
	let savingLang = $state(false);
	let savingDefaultTab = $state(false);
	let feedback = $state<string | null>(null);
	let errorMsg = $state<string | null>(null);

	$effect(() => {
		if (!initialized) {
			userName = data.user.userName;
			timezone = data.user.timezone || 'Asia/Jakarta';
			const defTab = data.adminDefaultTab;
			adminDefaultTab =
				defTab === 'catalog' || defTab === 'users' || defTab === 'badges'
					? defTab
					: 'queue';
			initialized = true;
		}
	});

	let passwordFeedback = $state<string | null>(null);
	let passwordError = $state<string | null>(null);

	async function switchLanguage(nextLang: Lang) {
		if (savingLang || lang === nextLang) return;
		savingLang = true;
		feedback = null;
		errorMsg = null;
		try {
			const res = await fetch('/api/admin/settings', {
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

	async function switchDefaultAdminTab(nextTab: 'queue' | 'catalog' | 'users' | 'badges') {
		if (savingDefaultTab || adminDefaultTab === nextTab) return;
		savingDefaultTab = true;
		feedback = null;
		errorMsg = null;
		try {
			const res = await fetch('/api/admin/settings', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ adminDefaultTab: nextTab })
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				errorMsg = json.error ?? t(lang, 'Gagal menyimpan preferensi.', 'Failed to save preference.');
				return;
			}
			adminDefaultTab = nextTab;
			await invalidateAll();
			feedback = t(lang, 'Halaman awal konsol admin diperbarui.', 'Default admin view updated.');
		} catch {
			errorMsg = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			savingDefaultTab = false;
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

	async function handleSaveProfile(e: SubmitEvent) {
		e.preventDefault();
		savingProfile = true;
		feedback = null;
		errorMsg = null;
		try {
			const res = await fetch('/api/admin/settings', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					userName: userName.trim(),
					timezone: timezone.trim()
				})
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				errorMsg = json.error ?? t(lang, 'Gagal menyimpan profil admin.', 'Failed to save admin profile.');
				return;
			}
			await invalidateAll();
			feedback = t(lang, 'Profil admin diperbarui.', 'Admin profile saved.');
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
			const res = await fetch('/api/admin/settings', {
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
</script>

<svelte:head>
	<title>{t(lang, 'Pengaturan Admin — Kutubuku', 'Admin Settings — Kutubuku')}</title>
</svelte:head>

<div class="mx-auto max-w-3xl space-y-6">
	<div>
		<h1 class="text-2xl font-extrabold tracking-tight text-slate-900">
			{t(lang, 'Pengaturan Admin', 'Admin Settings')}
		</h1>
		<p class="text-xs font-medium text-slate-500">
			{t(
				lang,
				'Kelola preferensi konsol moderator, keamanan akun admin, dan ekspor data platform.',
				'Manage moderator console preferences, admin account security, and platform data exports.'
			)}
		</p>
	</div>

	{#if feedback}
		<div class="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-bold text-teal-800">
			<Icon name="check-circle" class="h-4 w-4 shrink-0 text-teal-600" />
			<span>{feedback}</span>
		</div>
	{/if}
	{#if errorMsg}
		<div class="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-700">
			<Icon name="alert-triangle" class="h-4 w-4 shrink-0 text-red-600" />
			<span>{errorMsg}</span>
		</div>
	{/if}

	<!-- 1. Language & Admin Workspace -->
	<section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
		<div class="flex items-center gap-2.5">
			<span class="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
				<Icon name="globe" class="h-4 w-4" />
			</span>
			<div>
				<h2 class="text-sm font-extrabold text-slate-900">
					{t(lang, 'Bahasa & Tampilan Konsol', 'Language & Console Workspace')}
				</h2>
				<p class="text-xs font-medium text-slate-400">
					{t(lang, 'Pilih bahasa tampilan dan halaman awal konsol admin.', 'Choose display language and default admin landing view.')}
				</p>
			</div>
		</div>

		<div class="grid grid-cols-2 gap-2">
			<button
				type="button"
				disabled={savingLang}
				onclick={() => switchLanguage('id')}
				class="flex items-center justify-center gap-2 rounded-xl border-2 py-2.5 text-xs font-extrabold transition {lang === 'id'
					? 'border-teal-600 bg-teal-50 text-teal-900'
					: 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}"
			>
				<span class="rounded bg-slate-900/10 px-1.5 py-0.5 text-[10px] font-black">ID</span>
				<span>Bahasa Indonesia</span>
			</button>
			<button
				type="button"
				disabled={savingLang}
				onclick={() => switchLanguage('en')}
				class="flex items-center justify-center gap-2 rounded-xl border-2 py-2.5 text-xs font-extrabold transition {lang === 'en'
					? 'border-teal-600 bg-teal-50 text-teal-900'
					: 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}"
			>
				<span class="rounded bg-slate-900/10 px-1.5 py-0.5 text-[10px] font-black">EN</span>
				<span>English</span>
			</button>
		</div>

		<div class="border-t border-slate-100 pt-4 space-y-2">
			<span class="block text-xs font-extrabold text-slate-700">
				{t(lang, 'Halaman Awal Saat Masuk Admin', 'Default Admin Landing Section')}
			</span>
			<div class="grid grid-cols-2 gap-2 sm:grid-cols-4">
				{#each [
					{ id: 'queue', label: t(lang, 'Antrean', 'Queue') },
					{ id: 'catalog', label: t(lang, 'Katalog', 'Catalog') },
					{ id: 'users', label: t(lang, 'Pengguna', 'Users') },
					{ id: 'badges', label: t(lang, 'Lencana', 'Badges') }
				] as opt (opt.id)}
					<button
						type="button"
						disabled={savingDefaultTab}
						onclick={() => switchDefaultAdminTab(opt.id as 'queue' | 'catalog' | 'users' | 'badges')}
						class="rounded-xl border-2 py-2 text-xs font-extrabold transition {adminDefaultTab === opt.id
							? 'border-teal-600 bg-teal-50 text-teal-900'
							: 'border-slate-200 bg-white text-slate-600 hover:border-slate-300'}"
					>
						{opt.label}
					</button>
				{/each}
			</div>
		</div>
	</section>

	<!-- 2. Admin Profile -->
	<form
		onsubmit={handleSaveProfile}
		class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4"
	>
		<div class="flex items-center gap-2.5">
			<span class="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
				<Icon name="shield" class="h-4 w-4" />
			</span>
			<h2 class="text-sm font-extrabold text-slate-900">
				{t(lang, 'Profil Moderator', 'Moderator Profile')}
			</h2>
		</div>

		<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
			<label class="block space-y-1">
				<span class="text-xs font-extrabold text-slate-700">{t(lang, 'Nama Tampilan', 'Display Name')}</span>
				<input
					type="text"
					required
					minlength="2"
					maxlength="100"
					bind:value={userName}
					class="w-full rounded-xl border-2 border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
				/>
			</label>

			<div class="space-y-1">
				<div class="flex items-center justify-between">
					<label for="admin-tz" class="text-xs font-extrabold text-slate-700">
						{t(lang, 'Zona Waktu', 'Timezone')}
					</label>
					<button
						type="button"
						onclick={detectTimezone}
						class="text-[11px] font-extrabold text-teal-700 hover:underline"
					>
						{t(lang, 'Deteksi otomatis', 'Auto-detect')}
					</button>
				</div>
				<input
					id="admin-tz"
					type="text"
					bind:value={timezone}
					class="w-full rounded-xl border-2 border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
				/>
			</div>
		</div>

		<button
			type="submit"
			disabled={savingProfile}
			class="rounded-xl bg-slate-900 px-5 py-2.5 text-xs font-extrabold tracking-wider text-white uppercase transition hover:bg-slate-800 disabled:opacity-50"
		>
			{savingProfile
				? t(lang, 'Menyimpan...', 'Saving...')
				: t(lang, 'Simpan Profil', 'Save Profile')}
		</button>
	</form>

	<!-- 3. Security & Password -->
	<section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3.5">
		<div class="flex items-center gap-2.5">
			<span class="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
				<Icon name="lock" class="h-4 w-4" />
			</span>
			<div>
				<h2 class="text-sm font-extrabold text-slate-900">
					{t(lang, 'Keamanan & Kata Sandi', 'Security & Password')}
				</h2>
				<p class="text-xs font-medium text-slate-400">
					{data.authMethod === 'google'
						? t(lang, 'Akun admin ini login melalui Google OAuth.', 'This admin account authenticates via Google OAuth.')
						: t(lang, 'Perbarui kata sandi masuk akun admin.', 'Update your admin sign-in password.')}
				</p>
			</div>
		</div>

		{#if data.authMethod === 'google'}
			<div class="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs">
				<span class="font-bold text-slate-700">Google OAuth</span>
				<span class="inline-flex items-center gap-1 rounded-md bg-teal-50 px-2 py-0.5 text-[10px] font-extrabold text-teal-800 uppercase">
					<Icon name="check" class="h-3 w-3" />
					{t(lang, 'Terhubung', 'Connected')}
				</span>
			</div>
		{:else}
			<form onsubmit={handleChangePassword} class="space-y-3">
				{#if passwordFeedback}
					<div class="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-3.5 py-2 text-xs font-bold text-teal-800">
						<Icon name="check-circle" class="h-4 w-4 shrink-0 text-teal-600" />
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
					<span class="text-[11px] font-bold text-slate-600">{t(lang, 'Kata Sandi Saat Ini', 'Current Password')}</span>
					<input
						type="password"
						required
						autocomplete="current-password"
						bind:value={currentPassword}
						placeholder={t(lang, 'Kata sandi saat ini', 'Current password')}
						class="w-full rounded-xl border-2 border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
					/>
				</label>
				<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
					<label class="block space-y-1">
						<span class="text-[11px] font-bold text-slate-600">{t(lang, 'Kata Sandi Baru', 'New Password')}</span>
						<input
							type="password"
							required
							minlength="6"
							maxlength="128"
							autocomplete="new-password"
							bind:value={newPassword}
							placeholder={t(lang, 'Minimal 6 karakter', 'Min. 6 characters')}
							class="w-full rounded-xl border-2 border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
						/>
					</label>
					<label class="block space-y-1">
						<span class="text-[11px] font-bold text-slate-600">{t(lang, 'Ulangi Kata Sandi Baru', 'Confirm New Password')}</span>
						<input
							type="password"
							required
							minlength="6"
							maxlength="128"
							autocomplete="new-password"
							bind:value={confirmPassword}
							placeholder={t(lang, 'Ulangi kata sandi baru', 'Confirm new password')}
							class="w-full rounded-xl border-2 border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-900 focus:border-teal-600 focus:bg-white focus:outline-none"
						/>
					</label>
				</div>
				<button
					type="submit"
					disabled={savingPassword}
					class="rounded-xl border-2 border-slate-200 bg-white px-4 py-2 text-xs font-extrabold text-slate-700 transition hover:border-teal-600 hover:text-teal-700 disabled:opacity-50"
				>
					{savingPassword
						? t(lang, 'Memperbarui...', 'Updating...')
						: t(lang, 'Ubah Kata Sandi', 'Update Password')}
				</button>
			</form>
		{/if}
	</section>

	<!-- 4. Export Platform Data -->
	<section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-3">
		<div class="flex items-center gap-2.5">
			<span class="flex h-8 w-8 items-center justify-center rounded-xl bg-slate-100 text-slate-600">
				<Icon name="download" class="h-4 w-4" />
			</span>
			<div>
				<h2 class="text-sm font-extrabold text-slate-900">
					{t(lang, 'Ekspor Data Platform', 'Export Platform Data')}
				</h2>
				<p class="text-xs font-medium text-slate-400">
					{t(lang, 'Unduh salinan katalog buku atau daftar akun dalam format CSV.', 'Download a snapshot of the book catalog or user directory in CSV format.')}
				</p>
			</div>
		</div>

		<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
			<a
				href="/api/admin/export?type=books"
				download="kutubuku-books.csv"
				class="flex items-center justify-between rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-extrabold text-slate-700 transition hover:border-teal-600 hover:bg-white hover:text-teal-700"
			>
				<span class="inline-flex items-center gap-2">
					<Icon name="library" class="h-4 w-4 text-teal-600" />
					{t(lang, 'Ekspor Katalog Buku', 'Export Book Catalog')}
				</span>
				<span class="text-[10px] uppercase text-slate-400">.CSV</span>
			</a>
			<a
				href="/api/admin/export?type=users"
				download="kutubuku-users.csv"
				class="flex items-center justify-between rounded-xl border-2 border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-extrabold text-slate-700 transition hover:border-teal-600 hover:bg-white hover:text-teal-700"
			>
				<span class="inline-flex items-center gap-2">
					<Icon name="users" class="h-4 w-4 text-teal-600" />
					{t(lang, 'Ekspor Daftar Pengguna', 'Export User Directory')}
				</span>
				<span class="text-[10px] uppercase text-slate-400">.CSV</span>
			</a>
		</div>
	</section>

	<!-- 5. Session & Account Info -->
	<section class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div class="min-w-0 space-y-1">
				<div class="flex flex-wrap items-center gap-1.5">
					<span class="rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800 uppercase">
						Admin
					</span>
					<span class="rounded-md bg-teal-50 px-2 py-0.5 text-[10px] font-bold text-teal-800 uppercase">
						{data.authMethod}
					</span>
					<span class="text-[11px] font-bold text-slate-400">{data.user.userId}</span>
				</div>
				<div class="truncate text-xs font-extrabold text-slate-900">{data.user.userEmail}</div>
			</div>

			<form method="POST" action="/auth/logout">
				<button
					type="submit"
					class="inline-flex items-center gap-1.5 rounded-xl border-2 border-red-200 bg-red-50 px-3.5 py-2 text-xs font-extrabold text-red-600 transition hover:bg-red-100"
				>
					<Icon name="log-out" class="h-3.5 w-3.5" />
					{t(lang, 'Keluar', 'Sign Out')}
				</button>
			</form>
		</div>
	</section>
</div>
