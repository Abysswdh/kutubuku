<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import BookCover from '$lib/components/BookCover.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Mascot from '$lib/components/Mascot.svelte';
	import ProgressBar from '$lib/components/ProgressBar.svelte';
	import UserAvatar from '$lib/components/UserAvatar.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let locale = $derived(lang === 'id' ? 'id-ID' : 'en-US');
	let profile = $derived(data.profile);

	let copiedLink = $state(false);
	let togglingFollow = $state(false);
	let followError = $state<string | null>(null);

	function formatJoined(iso: string): string {
		const d = new Date(`${iso}T00:00:00Z`);
		if (Number.isNaN(d.getTime())) return iso;
		return d.toLocaleDateString(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' });
	}

	async function shareProfile() {
		const shareUrl = window.location.href;
		try {
			if (navigator.share) {
				await navigator.share({
					title: `${profile.userName} | Kutubuku`,
					text: t(
						lang,
						`Lihat progres baca ${profile.userName} di Kutubuku!`,
						`Check out ${profile.userName}'s reading progress on Kutubuku!`
					),
					url: shareUrl
				});
				return;
			}
			await navigator.clipboard.writeText(shareUrl);
			copiedLink = true;
			setTimeout(() => (copiedLink = false), 2200);
		} catch {
			try {
				await navigator.clipboard.writeText(shareUrl);
				copiedLink = true;
				setTimeout(() => (copiedLink = false), 2200);
			} catch {
				// ignore clipboard errors
			}
		}
	}

	async function handleToggleFollow() {
		if (togglingFollow) return;
		togglingFollow = true;
		followError = null;
		try {
			const res = await fetch('/api/sobat', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'follow', sobatUserId: profile.userId })
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				followError = json.error ?? t(lang, 'Gagal memperbarui status sobat.', 'Could not update follow status.');
				return;
			}
			await invalidateAll();
		} catch {
			followError = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			togglingFollow = false;
		}
	}

	let finishedCount = $derived(profile.books.filter((b) => b.status === 'finished').length);
</script>

<svelte:head>
	<title>{profile.userName} | {t(lang, 'Kartu Pembaca Kutubuku', 'Kutubuku Reader Card')}</title>
	<meta property="og:title" content="{profile.userName} | Kutubuku" />
	<meta
		property="og:description"
		content={t(
			lang,
			`Level ${profile.currentLevel} · ${profile.streakDays} hari streak · ${profile.totalXp} XP di Kutubuku.`,
			`Level ${profile.currentLevel} · ${profile.streakDays}-day streak · ${profile.totalXp} XP on Kutubuku.`
		)}
	/>
</svelte:head>

<div class="mx-auto max-w-xl space-y-6">
	{#if data.isAdminViewer}
		<div class="flex items-center justify-between rounded-2xl border border-slate-200 bg-white px-4 py-2.5 shadow-2xs">
			<a
				href="/admin?tab=users"
				class="inline-flex items-center gap-1.5 text-xs font-extrabold text-slate-700 transition hover:text-teal-700"
			>
				<Icon name="arrow-left" class="h-4 w-4" />
				<span>{t(lang, 'Kembali ke Daftar Pengguna', 'Back to Users Directory')}</span>
			</a>
			<span class="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-extrabold text-slate-500 uppercase">
				{profile.userId}
			</span>
		</div>
	{:else if data.isSelf}
		<div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-teal-200 bg-teal-50/70 px-4 py-2.5 text-xs">
			<a
				href="/profile"
				class="inline-flex items-center gap-1.5 font-extrabold text-teal-900 transition hover:text-accent"
			>
				<Icon name="arrow-left" class="h-4 w-4" />
				<span>{t(lang, 'Kembali ke Kamu', 'Back to You')}</span>
			</a>
			<span class="font-semibold text-teal-800/80">
				{t(lang, 'Ini tampilan yang dilihat orang lain', 'Public preview visible to anyone')}
			</span>
		</div>
	{/if}

	<!-- Public Reader Card -->
	<section class="overflow-hidden rounded-3xl border border-zinc-200/90 bg-white shadow-sm">
		<div class="bg-gradient-to-r from-teal-800 to-emerald-900 p-6 text-white">
			<div class="flex items-start justify-between gap-3">
				<div class="flex min-w-0 items-center gap-4">
					{#if data.isSelf}
						<UserAvatar avatar={page.data.avatar} userName={profile.userName} size="lg" variant="dark" />
					{:else}
						<div class="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-xl font-black text-white ring-1 ring-white/25">
							{profile.initials}
						</div>
					{/if}
					<div class="min-w-0 flex-1">
						<h1 class="truncate text-xl font-black text-white">{profile.userName}</h1>
						<p class="mt-0.5 text-xs font-semibold text-teal-100/80">
							Level {profile.currentLevel} · {t(lang, 'Bergabung', 'Joined')} {formatJoined(profile.memberSince)}
						</p>
					</div>
				</div>

				<div class="flex shrink-0 items-center gap-1.5">
					<button
						type="button"
						onclick={shareProfile}
						title={t(lang, 'Bagikan tautan profil', 'Share profile link')}
						aria-label={t(lang, 'Bagikan tautan profil', 'Share profile link')}
						class="inline-flex h-9 items-center gap-1.5 rounded-xl bg-white/15 px-3 text-xs font-extrabold text-white transition hover:bg-white/25"
					>
						<Icon name={copiedLink ? 'check' : 'share'} class="h-3.5 w-3.5" />
						<span>{copiedLink ? t(lang, 'Disalin!', 'Copied!') : t(lang, 'Bagikan', 'Share')}</span>
					</button>

					{#if data.isLoggedIn && !data.isAdminViewer && !data.isSelf}
						<button
							type="button"
							disabled={togglingFollow}
							onclick={handleToggleFollow}
							class="inline-flex h-9 items-center gap-1 rounded-xl px-3 text-xs font-extrabold transition disabled:opacity-60 {data.isFollowing
								? 'bg-white/20 text-white hover:bg-red-500/30'
								: 'bg-white text-teal-950 hover:bg-teal-50'}"
						>
							<Icon name={data.isFollowing ? 'check' : 'plus'} class="h-3.5 w-3.5" />
							<span>{data.isFollowing ? t(lang, 'Sobat', 'Following') : t(lang, 'Ajak Sobat', 'Add Sobat')}</span>
						</button>
					{/if}
				</div>
			</div>

			{#if followError}
				<p class="mt-3 rounded-xl bg-red-500/20 px-3 py-1.5 text-xs font-bold text-red-100">
					{followError}
				</p>
			{/if}
		</div>

		<div class="grid grid-cols-3 gap-2.5 p-5">
			<div class="rounded-2xl border border-zinc-100 bg-zinc-50 p-3 text-center">
				<div class="flex items-center justify-center gap-1.5 text-lg font-black text-zinc-900">
					<Icon name="flame" class="h-4 w-4 text-reward" filled />
					<span>{profile.streakDays}</span>
				</div>
				<div class="mt-0.5 text-[10px] font-bold text-zinc-400 uppercase">Streak</div>
			</div>
			<div class="rounded-2xl border border-zinc-100 bg-zinc-50 p-3 text-center">
				<div class="flex items-center justify-center gap-1.5 text-lg font-black text-zinc-900">
					<Icon name="zap" class="h-4 w-4 text-accent" filled />
					<span>{profile.totalXp.toLocaleString(locale)}</span>
				</div>
				<div class="mt-0.5 text-[10px] font-bold text-zinc-400 uppercase">Total XP</div>
			</div>
			<div class="rounded-2xl border border-zinc-100 bg-zinc-50 p-3 text-center">
				<div class="flex items-center justify-center gap-1.5 text-lg font-black text-zinc-900">
					<Icon name="book-open" class="h-4 w-4 text-teal-700" />
					<span>{finishedCount}</span>
				</div>
				<div class="mt-0.5 text-[10px] font-bold text-zinc-400 uppercase">
					{t(lang, 'Selesai', 'Finished')}
				</div>
			</div>
		</div>
	</section>

	{#if profile.challenge}
		<section class="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs space-y-3">
			<div class="flex items-center justify-between gap-2">
				<div class="flex items-center gap-2">
					<span class="flex h-8 w-8 items-center justify-center rounded-xl bg-reward-subtle text-reward">
						<Icon name="trophy" class="h-4 w-4" />
					</span>
					<h2 class="text-sm font-extrabold text-zinc-900">
						{t(lang, `Tantangan Baca ${profile.challenge.year}`, `${profile.challenge.year} Reading Challenge`)}
					</h2>
				</div>
				<span class="shrink-0 rounded-lg bg-reward-subtle px-2.5 py-0.5 text-[11px] font-extrabold text-reward-text">
					{profile.challenge.completedBooks} / {profile.challenge.targetBooks} {t(lang, 'Buku', 'Books')}
				</span>
			</div>
			<ProgressBar
				value={profile.challenge.completedBooks}
				max={profile.challenge.targetBooks}
				sublabel={t(
					lang,
					`${profile.challenge.completedBooks} dari ${profile.challenge.targetBooks} buku selesai`,
					`${profile.challenge.completedBooks} of ${profile.challenge.targetBooks} books finished`
				)}
				heightClass="h-2"
			/>
		</section>
	{/if}

	{#if profile.badges.length > 0}
		<section class="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs space-y-3">
			<h2 class="text-xs font-extrabold tracking-wider text-zinc-400 uppercase">
				{t(lang, 'Lencana Terbuka', 'Unlocked Badges')} ({profile.badges.length})
			</h2>
			<div class="flex flex-wrap gap-2">
				{#each profile.badges as badge (badge.id)}
					<span class="inline-flex items-center gap-1.5 rounded-xl border border-reward-muted bg-reward-subtle px-3 py-1.5 text-xs font-extrabold text-reward-text">
						<Icon name="award" class="h-3.5 w-3.5 text-reward" />
						<span>{badge.title}</span>
					</span>
				{/each}
			</div>
		</section>
	{/if}

	<section class="space-y-3">
		<h2 class="text-xs font-extrabold tracking-wider text-zinc-400 uppercase">
			{t(lang, 'Rak Buku Publik', 'Public Bookshelf')}
		</h2>

		{#if profile.books.length === 0}
			<div class="rounded-2xl border-2 border-dashed border-zinc-200 bg-white p-7 text-center space-y-2">
				{#if !data.isAdminViewer}
					<div class="mx-auto flex justify-center">
						<Mascot mood="sleepy" size="md" label={t(lang, 'Rak buku belum terisi', 'Empty shelf')} />
					</div>
				{/if}
				<p class="text-xs font-semibold text-zinc-500">
					{t(
						lang,
						'Pembaca ini belum menampilkan buku yang sedang dibaca atau selesai.',
						'This reader has not shared any active or finished books yet.'
					)}
				</p>
			</div>
		{:else}
			<div class="space-y-2.5">
				{#each profile.books as book (book.bookId)}
					<div class="flex items-start gap-3.5 rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs">
						<BookCover title={book.title} author={book.author} genre={book.genre} size="sm" />
						<div class="min-w-0 flex-1 space-y-2">
							<div class="flex items-start justify-between gap-2">
								<div class="min-w-0">
									<h3 class="truncate text-sm font-extrabold text-zinc-900">{book.title}</h3>
									<p class="truncate text-xs font-semibold text-zinc-500">{book.author}</p>
								</div>
								<span
									class="shrink-0 rounded-lg px-2 py-0.5 text-[10px] font-extrabold uppercase {book.status === 'finished'
										? 'bg-accent-subtle text-accent-text'
										: 'bg-reward-subtle text-reward-text'}"
								>
									{book.status === 'finished'
										? t(lang, 'Selesai', 'Finished')
										: t(lang, 'Dibaca', 'Reading')}
								</span>
							</div>
							<ProgressBar
								value={book.currentPage}
								max={book.totalPages}
								sublabel="{book.currentPage} / {book.totalPages} {t(lang, 'halaman', 'pages')}"
								heightClass="h-1.5"
							/>
						</div>
					</div>
				{/each}
			</div>
		{/if}
	</section>

	{#if !data.isLoggedIn}
		<section class="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-800 to-emerald-900 p-6 text-center text-white space-y-3 shadow-sm">
			<p class="text-sm font-extrabold">
				{t(lang, 'Ingin mulai membangun streak bacamu sendiri?', 'Want to build your own reading streak?')}
			</p>
			<a
				href="/auth"
				class="btn-tactile inline-flex items-center gap-1.5 rounded-2xl border-teal-200 bg-white px-5 py-2.5 text-xs font-extrabold text-teal-900 shadow-xs hover:bg-teal-50"
			>
				<span>{t(lang, 'Gabung Kutubuku Gratis', 'Join Kutubuku Free')}</span>
				<Icon name="arrow-right" class="h-3.5 w-3.5" />
			</a>
		</section>
	{/if}
</div>
