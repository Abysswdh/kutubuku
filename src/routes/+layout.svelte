<script lang="ts">
	import './layout.css';
	import type { LayoutProps } from './$types';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { LANG_COOKIE, t, type Lang } from '$lib/i18n';
	import AdminNav from '$lib/components/AdminNav.svelte';
	import BottomNav from '$lib/components/BottomNav.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import LoadingOverlay from '$lib/components/LoadingOverlay.svelte';
	import StatsHubModal from '$lib/components/StatsHubModal.svelte';

	let { data, children }: LayoutProps = $props();

	let lang = $derived<Lang>(data.lang === 'en' ? 'en' : 'id');
	let stats = $derived(data.stats);
	let dailyGoal = $derived(data.dailyGoal);
	let isOnboarding = $derived(page.url.pathname.startsWith('/onboarding'));
	let isAuthOrOnboarding = $derived(
		page.url.pathname.startsWith('/auth') || isOnboarding
	);
	let isGuestView = $derived(!data.user);
	let isAdminUser = $derived(data.user?.role === 'admin');
	let isCatalogActive = $derived(page.url.pathname.startsWith('/catalog'));

	let statsHubOpen = $state(false);
	let statsHubTab = $state<'streak' | 'xp'>('streak');
	let currentlyReadingBook = $derived(data.books.find((b) => b.status === 'reading'));

	function openStatsHub(tab: 'streak' | 'xp') {
		statsHubTab = tab;
		statsHubOpen = true;
	}

	async function toggleGuestLang() {
		const next: Lang = lang === 'id' ? 'en' : 'id';
		document.cookie = `${LANG_COOKIE}=${next}; path=/; max-age=31536000; samesite=lax`;
		document.documentElement.lang = next;
		await invalidateAll();
	}
</script>

<svelte:head>
	<title>
		{isAdminUser
			? t(lang, 'Kutubuku Admin — Panel Moderator', 'Kutubuku Admin — Moderator Console')
			: t(lang, 'Kutubuku — Jurnal Baca Harian', 'Kutubuku — Gamified Book Journal')}
	</title>
	<meta
		name="description"
		content={t(
			lang,
			'Jurnal baca minimalis untuk mencatat halaman harian, menjaga streak, dan menyelesaikan buku yang kamu punya.',
			'A minimalist, gamified book reading journal to track daily pages, streaks, and reading habits.'
		)}
	/>
</svelte:head>

<div
	class="min-h-dvh antialiased selection:bg-accent-muted selection:text-accent-text {isAdminUser
		? 'bg-slate-50 text-slate-900'
		: 'bg-[#f6f8f7] text-zinc-900'}"
>
	<LoadingOverlay {lang} isAdmin={isAdminUser} />
	{#if isAuthOrOnboarding}
		<main
			class="mx-auto flex min-h-dvh w-full flex-col justify-center px-4 py-8 sm:py-10 {isOnboarding
				? 'max-w-2xl'
				: 'max-w-md'}"
		>
			{@render children()}
		</main>
	{:else if isGuestView}
		<!-- Public Guest Top Bar -->
		<header class="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/90 backdrop-blur-sm">
			<div class="mx-auto flex max-w-4xl items-center justify-between gap-2 px-4 py-3">
				<a href="/" aria-label="Kutubuku" class="flex shrink-0 items-center">
					<img src="/brand/logo-mark-teal.svg" alt="Kutubuku" class="h-8 w-8 sm:hidden" />
					<img src="/brand/logo-full-teal.svg" alt="Kutubuku" class="hidden h-8 w-auto sm:block" />
				</a>
				<div class="flex items-center gap-1.5 text-xs font-extrabold sm:gap-2">
					<button
						type="button"
						onclick={toggleGuestLang}
						aria-label={t(lang, 'Ganti bahasa ke Inggris', 'Switch language to Indonesian')}
						class="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-2 text-[11px] font-extrabold text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-900"
					>
						<Icon name="globe" class="h-3.5 w-3.5 text-accent" />
						<span>{lang.toUpperCase()}</span>
					</button>
					<a
						href="/catalog"
						aria-current={isCatalogActive ? 'page' : undefined}
						class="rounded-xl px-3 py-2 transition sm:px-3.5 {isCatalogActive
							? 'bg-accent-subtle text-accent'
							: 'text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900'}"
					>
						{t(lang, 'Katalog', 'Catalog')}
					</a>
					<a
						href="/auth?mode=login"
						class="rounded-xl bg-accent px-3.5 py-2 text-white shadow-xs transition hover:bg-accent-hover sm:px-4"
					>
						{t(lang, 'Masuk', 'Sign In')}
					</a>
				</div>
			</div>
		</header>
		<main class="mx-auto w-full max-w-4xl px-4 py-8">
			{@render children()}
		</main>
	{:else if isAdminUser}
		<!-- Completely Separate Dark-Slate Admin Backoffice Shell -->
		<AdminNav
			currentPath={page.url.pathname}
			currentSearch={page.url.search}
			pendingCount={data.adminPendingCount ?? 0}
			defaultAdminTab={data.adminDefaultTab ?? 'queue'}
			userName={data.user?.userName ?? ''}
			userEmail={data.user?.userEmail ?? ''}
			{lang}
		/>

		<div class="md:pl-20 lg:pl-64">
			<!-- Mobile-only slim dark-slate header -->
			<header class="sticky top-0 z-30 border-b border-slate-800 bg-slate-900 text-white md:hidden">
				<div class="flex items-center justify-between gap-3 px-4 py-2.5 text-xs font-extrabold">
					<div class="flex items-center gap-2">
						<a href="/admin" aria-label="Kutubuku Admin" class="flex items-center">
							<img src="/brand/logo-full-white.svg" alt="Kutubuku" class="h-6 w-auto" />
						</a>
						<span class="rounded-md border border-teal-400/30 bg-teal-500/15 px-1.5 py-0.5 text-[10px] font-extrabold text-teal-300 uppercase">
							Admin
						</span>
					</div>
					<form method="POST" action="/auth/logout">
						<button
							type="submit"
							class="inline-flex items-center gap-1 rounded-xl border border-slate-700 bg-slate-800 px-3 py-1.5 text-[11px] font-extrabold text-slate-200 transition hover:border-red-500/40 hover:bg-red-500/15 hover:text-red-300"
						>
							<Icon name="log-out" class="h-3.5 w-3.5" />
							<span>{t(lang, 'Keluar', 'Sign Out')}</span>
						</button>
					</form>
				</div>
			</header>

			<main class="mx-auto w-full max-w-5xl px-4 pt-5 pb-28 md:px-8 md:py-8">
				{@render children()}
			</main>
		</div>
	{:else}
		<!-- Reader App Shell -->
		<BottomNav currentPath={page.url.pathname} currentUserId={data.user?.userId} {lang} />

		<div class="md:pl-20 lg:pl-60">
			{#if stats && dailyGoal}
				<header class="sticky top-0 z-30 border-b border-zinc-200/80 bg-white/90 backdrop-blur-sm">
					<div class="mx-auto flex max-w-2xl items-center justify-between gap-2 px-3 py-2.5 text-[11px] font-extrabold sm:gap-3 sm:px-4 sm:text-xs">
						<a href="/" aria-label="Kutubuku" class="flex shrink-0 items-center md:hidden">
							<img src="/brand/logo-mark-teal.svg" alt="Kutubuku" class="h-7 w-7 sm:hidden" />
							<img src="/brand/logo-full-teal.svg" alt="Kutubuku" class="hidden h-7 w-auto sm:block" />
						</a>

						<div class="flex flex-1 items-center justify-end gap-1.5 sm:gap-2.5 md:justify-between">
							<!-- Clickable Streak Pill -->
							<button
								type="button"
								onclick={() => openStatsHub('streak')}
								class="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-reward-muted/80 bg-reward-subtle px-2.5 py-1 text-reward-text transition hover:border-reward hover:shadow-2xs active:scale-95 sm:gap-1.5 sm:px-3"
								title={t(lang, 'Lihat detail streak baca', 'View reading streak hub')}
							>
								<Icon name="flame" class="h-3.5 w-3.5 shrink-0 text-reward animate-flame" filled />
								<span>{stats.streakDays}</span>
							</button>

							<!-- Clickable XP Pill -->
							<button
								type="button"
								onclick={() => openStatsHub('xp')}
								class="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border border-accent/25 bg-accent-subtle px-2.5 py-1 text-accent-text transition hover:border-accent hover:shadow-2xs active:scale-95 sm:gap-1.5 sm:px-3"
								title={t(lang, 'Lihat detail XP & Level', 'View XP & Level hub')}
							>
								<Icon name="zap" class="h-3.5 w-3.5 shrink-0 text-accent" filled />
								<span>{stats.totalXp} XP</span>
							</button>

							<!-- Daily Pages Pill -->
							<a
								href="/planner"
								class="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-100 sm:gap-1.5 sm:px-3"
								title={t(lang, 'Target halaman hari ini · Buka Jadwal', "Today's reading goal · Open Planner")}
							>
								<Icon name="book-open" class="h-3.5 w-3.5 shrink-0 text-zinc-500" />
								<span>{stats.todayPagesRead}/{dailyGoal.targetPages} {t(lang, 'hlm', 'p')}</span>
							</a>
						</div>
					</div>
				</header>

				<StatsHubModal
					open={statsHubOpen}
					initialTab={statsHubTab}
					{stats}
					{dailyGoal}
					weekDays={data.weekDays ?? []}
					badges={data.badges ?? []}
					currentlyReading={currentlyReadingBook}
					{lang}
					onClose={() => (statsHubOpen = false)}
				/>
			{/if}

			<main class="mx-auto w-full max-w-2xl px-4 pt-5 pb-28 md:pt-8 md:pb-12">
				{@render children()}
			</main>
		</div>
	{/if}
</div>
