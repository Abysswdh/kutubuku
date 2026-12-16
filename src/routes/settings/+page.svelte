<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { t, type Lang } from '$lib/i18n';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let lang = $derived<Lang>(data.lang === 'en' ? 'en' : 'id');
	let isAdmin = $derived(data.user.role === 'admin');

	let userName = $state('');
	let timezone = $state('Asia/Jakarta');
	let maxConcurrentBooks = $state(3);
	let targetBooks = $state(12);
	let targetPages = $state(3600);
	let adminDefaultTab = $state<'queue' | 'catalog' | 'users' | 'badges'>('queue');
	let initialized = $state(false);

	let currentPassword = $state('');
	let newPassword = $state('');
	let confirmPassword = $state('');
	let savingPassword = $state(false);

	let savingProfile = $state(false);
	let savingLang = $state(false);
	let savingDefaultTab = $state(false);
	let copiedProfileUrl = $state(false);
	let feedback = $state<string | null>(null);
	let errorMsg = $state<string | null>(null);

	$effect(() => {
		if (!initialized) {
			userName = data.user.userName;
			timezone = data.user.timezone || 'Asia/Jakarta';
			maxConcurrentBooks = data.user.maxConcurrentBooks || 3;
			targetBooks = data.challenge?.targetBooks || 12;
			targetPages = data.challenge?.targetPages || 3600;
			const defTab = data.adminDefaultTab;
			adminDefaultTab =
				defTab === 'catalog' || defTab === 'users' || defTab === 'badges'
					? defTab
					: 'queue';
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
			if (!json.ok) {
				errorMsg = json.error ?? 'Gagal mengganti bahasa.';
				return;
			}
			await invalidateAll();
			feedback = nextLang === 'en' ? 'Language switched to English.' : 'Bahasa diubah ke Indonesia.';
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
			const res = await fetch('/api/settings', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ adminDefaultTab: nextTab })
			});
			const json = await res.json();
			if (!json.ok) {
				errorMsg = json.error ?? t(lang, 'Gagal menyimpan preferensi.', 'Failed to save preference.');
				return;
			}
			adminDefaultTab = nextTab;
			await invalidateAll();
			feedback = t(lang, 'Halaman awal admin diperbarui.', 'Default admin view updated.');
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

	async function handleSaveSettings(e: SubmitEvent) {
		e.preventDefault();
		savingProfile = true;
		feedback = null;
		errorMsg = null;
		try {
			const res = await fetch('/api/settings', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(
					isAdmin
						? {
								userName: userName.trim(),
								timezone: timezone.trim()
							}
						: {
								userName: userName.trim(),
								timezone: timezone.trim(),
								maxConcurrentBooks: Number(maxConcurrentBooks),
								targetBooks: Number(targetBooks),
								targetPages: Number(targetPages)
							}
				)
			});
			const json = await res.json();
			if (!json.ok) {
				errorMsg = json.error ?? t(lang, 'Gagal menyimpan pengaturan.', 'Failed to save settings.');
				return;
			}
			await invalidateAll();
			feedback = t(lang, 'Pengaturan berhasil disimpan.', 'Settings saved.');
		} finally {
			savingProfile = false;
		}
	}

	async function handleChangePassword(e: SubmitEvent) {
		e.preventDefault();
		feedback = null;
		errorMsg = null;

		if (newPassword.length < 6) {
			errorMsg = t(lang, 'Kata sandi baru minimal 6 karakter.', 'New password must be at least 6 characters.');
			return;
		}
		if (newPassword !== confirmPassword) {
			errorMsg = t(lang, 'Konfirmasi kata sandi tidak cocok.', 'New passwords do not match.');
			return;
		}

		savingPassword = true;
		try {
			const res = await fetch('/api/settings', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					currentPassword,
					newPassword
				})
			});
			const json = await res.json();
			if (!json.ok) {
				errorMsg = json.error ?? t(lang, 'Gagal mengubah kata sandi.', 'Failed to change password.');
				return;
			}
			currentPassword = '';
			newPassword = '';
			confirmPassword = '';
			feedback = t(lang, 'Kata sandi berhasil diperbarui.', 'Password updated.');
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

<div class="space-y-6 {isAdmin ? 'mx-auto max-w-3xl' : ''}">
	<div>
		<h1 class="{isAdmin ? 'text-2xl' : 'text-xl'} font-extrabold tracking-tight text-zinc-900">
			{t(lang, 'Pengaturan', 'Settings')}
		</h1>
		<p class="text-xs font-semibold text-zinc-400">
			{isAdmin
				? t(lang, 'Atur bahasa, tampilan konsol admin, keamanan akun, dan ekspor data.', 'Manage display language, admin workspace defaults, account security, and data exports.')
				: t(lang, 'Atur bahasa, target baca, keamanan, dan preferensi akunmu.', 'Manage language, reading targets, security, and account preferences.')}
		</p>
	</div>

	{#if feedback}
		<div class="rounded-xl border border-accent/30 bg-accent-subtle px-4 py-2.5 text-xs font-bold text-accent-text">
			✓ {feedback}
		</div>
	{/if}
	{#if errorMsg}
		<div class="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-700">
			⚠️ {errorMsg}
		</div>
	{/if}

	<!-- 1. Language & Workspace -->
	<section class="rounded-2xl border-2 border-zinc-200 bg-white p-5 space-y-4">
		<div>
			<h2 class="text-sm font-extrabold text-zinc-900">
				{t(lang, 'Bahasa & Tampilan', 'Language & Workspace')}
			</h2>
			<p class="text-xs font-medium text-zinc-400">
				{t(lang, 'Pilih bahasa tampilan untuk seluruh halaman Kutubuku.', 'Choose display language across Kutubuku.')}
			</p>
		</div>

		<div class="grid grid-cols-2 gap-2">
			<button
				type="button"
				disabled={savingLang}
				onclick={() => switchLanguage('id')}
				class="rounded-xl border-2 py-2.5 text-xs font-extrabold transition {lang === 'id'
					? 'border-accent bg-accent-subtle text-accent-text'
					: 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300'}"
			>
				🇮🇩 Bahasa Indonesia
			</button>
			<button
				type="button"
				disabled={savingLang}
				onclick={() => switchLanguage('en')}
				class="rounded-xl border-2 py-2.5 text-xs font-extrabold transition {lang === 'en'
					? 'border-accent bg-accent-subtle text-accent-text'
					: 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300'}"
			>
				🇬🇧 English
			</button>
		</div>

		{#if isAdmin}
			<div class="border-t border-zinc-100 pt-4 space-y-2">
				<div>
					<span class="block text-xs font-extrabold text-zinc-700">
						{t(lang, 'Halaman Awal Konsol Admin', 'Default Admin Landing View')}
					</span>
					<p class="text-[11px] font-medium text-zinc-400">
						{t(lang, 'Pilih tab yang langsung terbuka saat masuk ke konsol admin.', 'Choose which section opens by default when visiting the admin console.')}
					</p>
				</div>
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
								? 'border-accent bg-accent-subtle text-accent-text'
								: 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300'}"
						>
							{opt.label}
						</button>
					{/each}
				</div>
			</div>
		{/if}
	</section>

	<!-- 2. Profile & Reading Goals Form -->
	<form
		onsubmit={handleSaveSettings}
		class="rounded-2xl border-2 border-zinc-200 bg-white p-5 space-y-4"
	>
		<h2 class="text-sm font-extrabold text-zinc-900">
			{isAdmin
				? t(lang, 'Profil Admin', 'Admin Profile')
				: t(lang, 'Profil & Target Baca', 'Profile & Reading Goals')}
		</h2>

		<div class="grid grid-cols-1 gap-4 {isAdmin ? 'sm:grid-cols-2' : ''}">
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
		</div>

		{#if !isAdmin}
			<div class="space-y-1.5">
				<span class="block text-xs font-extrabold text-zinc-700">
					{t(lang, 'Batas Buku Dibaca Bersamaan', 'Max Concurrent Books')}
				</span>
				<div class="grid grid-cols-4 gap-2">
					{#each [1, 2, 3, 5] as count}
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
						step="100"
						required
						bind:value={targetPages}
						class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 py-2 text-sm font-bold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
					/>
				</label>
			</div>
		{/if}

		<button
			type="submit"
			disabled={savingProfile}
			class="w-full rounded-xl bg-accent py-2.5 text-xs font-extrabold tracking-wider text-white uppercase transition hover:bg-accent-hover disabled:opacity-50"
		>
			{savingProfile
				? t(lang, 'Menyimpan...', 'Saving...')
				: t(lang, 'Simpan Perubahan', 'Save Changes')}
		</button>
	</form>

	<!-- 3. Security & Password -->
	<section class="rounded-2xl border-2 border-zinc-200 bg-white p-5 space-y-3.5">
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

		{#if data.authMethod === 'google'}
			<div class="flex items-center justify-between rounded-xl border border-zinc-200 bg-zinc-50 px-4 py-3 text-xs">
				<span class="font-bold text-zinc-700">Google OAuth</span>
				<span class="rounded-md bg-accent-subtle px-2 py-0.5 text-[10px] font-extrabold text-accent-text uppercase">
					✓ {t(lang, 'Terhubung', 'Connected')}
				</span>
			</div>
		{:else}
			<form onsubmit={handleChangePassword} class="space-y-3">
				<input
					type="password"
					required
					bind:value={currentPassword}
					placeholder={t(lang, 'Kata sandi saat ini', 'Current password')}
					class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
				/>
				<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
					<input
						type="password"
						required
						minlength="6"
						bind:value={newPassword}
						placeholder={t(lang, 'Kata sandi baru (min. 6 karakter)', 'New password (min. 6 chars)')}
						class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
					/>
					<input
						type="password"
						required
						minlength="6"
						bind:value={confirmPassword}
						placeholder={t(lang, 'Ulangi kata sandi baru', 'Confirm new password')}
						class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
					/>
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

	<!-- 4. Admin CSV Data Export -->
	{#if isAdmin}
		<section class="rounded-2xl border-2 border-zinc-200 bg-white p-5 space-y-3">
			<div>
				<h2 class="text-sm font-extrabold text-zinc-900">
					{t(lang, 'Ekspor Data Platform', 'Export Platform Data')}
				</h2>
				<p class="text-xs font-medium text-zinc-400">
					{t(lang, 'Unduh salinan katalog buku atau daftar akun dalam format CSV.', 'Download a snapshot of the book catalog or user directory in CSV format.')}
				</p>
			</div>
			<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
				<a
					href="/api/admin/export?type=books"
					download="kutubuku-books.csv"
					class="flex items-center justify-between rounded-xl border-2 border-zinc-200 bg-zinc-50 px-4 py-2.5 text-xs font-extrabold text-zinc-700 transition hover:border-accent hover:bg-white hover:text-accent"
				>
					<span>📚 {t(lang, 'Ekspor Katalog Buku', 'Export Book Catalog')}</span>
					<span class="text-[10px] uppercase text-zinc-400">.CSV</span>
				</a>
				<a
					href="/api/admin/export?type=users"
					download="kutubuku-users.csv"
					class="flex items-center justify-between rounded-xl border-2 border-zinc-200 bg-zinc-50 px-4 py-2.5 text-xs font-extrabold text-zinc-700 transition hover:border-accent hover:bg-white hover:text-accent"
				>
					<span>👥 {t(lang, 'Ekspor Daftar Pengguna', 'Export User Directory')}</span>
					<span class="text-[10px] uppercase text-zinc-400">.CSV</span>
				</a>
			</div>
		</section>
	{/if}

	<!-- 5. Account Details & Session -->
	<section class="rounded-2xl border-2 border-zinc-200 bg-white p-5 space-y-3">
		<div class="flex flex-wrap items-center justify-between gap-3">
			<div class="min-w-0 space-y-1">
				<div class="flex flex-wrap items-center gap-1.5">
					<span
						class="rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase {isAdmin
							? 'bg-reward-subtle text-reward-text'
							: 'bg-zinc-100 text-zinc-600'}"
					>
						{data.user.role}
					</span>
					<span class="rounded-md bg-accent-subtle px-2 py-0.5 text-[10px] font-bold text-accent-text uppercase">
						{data.authMethod}
					</span>
					<span class="text-[11px] font-bold text-zinc-400">{data.user.userId}</span>
				</div>
				<div class="truncate text-xs font-extrabold text-zinc-900">{data.user.userEmail}</div>
				{#if !isAdmin}
					<div class="flex flex-wrap items-center gap-3 pt-0.5">
						<a href="/u/{data.user.userId}" class="text-xs font-bold text-accent hover:underline">
							{t(lang, 'Lihat Kartu Profil Publik →', 'View Public Profile Card →')}
						</a>
						<button
							type="button"
							onclick={copyPublicProfileLink}
							class="text-xs font-bold text-zinc-500 hover:text-zinc-800"
						>
							{copiedProfileUrl ? t(lang, '✓ Tautan Disalin', '✓ Copied') : t(lang, 'Salin Tautan', 'Copy Link')}
						</button>
					</div>
				{/if}
			</div>

			<form method="POST" action="/auth/logout">
				<button
					type="submit"
					class="rounded-xl border-2 border-red-200 bg-red-50 px-3.5 py-2 text-xs font-extrabold text-red-600 transition hover:bg-red-100"
				>
					{t(lang, 'Keluar', 'Sign Out')}
				</button>
			</form>
		</div>
	</section>
</div>
