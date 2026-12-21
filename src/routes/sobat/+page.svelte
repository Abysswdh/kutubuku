<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import Icon, { type IconName } from '$lib/components/Icon.svelte';
	import Mascot from '$lib/components/Mascot.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let activeTab = $state<'feed' | 'leaderboard' | 'find'>('feed');
	let searchQuery = $state('');
	let busyKey = $state<string | null>(null);
	let sobatError = $state<string | null>(null);

	let feed = $derived(data.feed);
	let leaderboard = $derived(data.leaderboard);
	let directory = $derived(data.directory);

	let followingCount = $derived(directory.filter((u) => u.isFollowing).length);

	let filteredDirectory = $derived.by(() => {
		const q = searchQuery.trim().toLowerCase();
		if (!q) return directory;
		return directory.filter((u) => u.userName.toLowerCase().includes(q));
	});

	function resolveActivityIcon(raw: string): { name: IconName; tone: string } {
		if (raw === 'trophy') return { name: 'trophy', tone: 'bg-reward-subtle text-reward' };
		if (raw === 'flame') return { name: 'flame', tone: 'bg-orange-50 text-orange-600' };
		if (raw === 'zap') return { name: 'zap', tone: 'bg-amber-50 text-amber-600' };
		return { name: 'book-open', tone: 'bg-accent-subtle text-accent' };
	}

	async function handleCelebrate(activityKey: string) {
		if (busyKey) return;
		busyKey = activityKey;
		sobatError = null;
		try {
			const res = await fetch('/api/sobat', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'celebrate', activityKey })
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				sobatError = json.error ?? t(lang, 'Gagal mengirim apresiasi.', 'Could not send cheer.');
				return;
			}
			await invalidateAll();
		} catch {
			sobatError = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			busyKey = null;
		}
	}

	async function handleFollow(sobatUserId: string) {
		if (busyKey) return;
		busyKey = sobatUserId;
		sobatError = null;
		try {
			const res = await fetch('/api/sobat', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ action: 'follow', sobatUserId })
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				sobatError = json.error ?? t(lang, 'Gagal memperbarui daftar sobat.', 'Could not update sobat list.');
				return;
			}
			await invalidateAll();
		} catch {
			sobatError = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			busyKey = null;
		}
	}
</script>

<svelte:head>
	<title>Sobat — Kutubuku</title>
</svelte:head>

<div class="space-y-5">
	<!-- Header -->
	<div class="flex items-start justify-between gap-2">
		<div>
			<h1 class="text-xl font-extrabold tracking-tight text-zinc-900">Sobat</h1>
			<p class="text-xs font-medium text-zinc-500">
				{t(lang, 'Ikuti progres baca teman dan rayakan pencapaian mereka.', 'Follow reading buddies and cheer their milestones.')}
			</p>
		</div>
		<span class="shrink-0 rounded-lg bg-accent-subtle px-2.5 py-1 text-xs font-extrabold text-accent-text">
			{followingCount} {t(lang, 'mengikuti', 'following')}
		</span>
	</div>

	{#if sobatError}
		<div class="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
			<span class="inline-flex items-center gap-2">
				<Icon name="alert-triangle" class="h-4 w-4 shrink-0" />
				<span>{sobatError}</span>
			</span>
			<button type="button" onclick={() => (sobatError = null)} aria-label={t(lang, 'Tutup', 'Dismiss')}>
				<Icon name="x" class="h-4 w-4" />
			</button>
		</div>
	{/if}

	<!-- 3-Tab Switcher -->
	<div class="grid grid-cols-3 gap-1.5 rounded-2xl border border-zinc-200/90 bg-white p-1.5 text-xs font-extrabold shadow-xs">
		<button
			type="button"
			onclick={() => (activeTab = 'feed')}
			class="rounded-xl py-2 transition {activeTab === 'feed'
				? 'bg-accent text-white shadow-2xs'
				: 'text-zinc-500 hover:bg-zinc-50 hover:text-zinc-800'}"
		>
			{t(lang, 'Aktivitas', 'Feed')}
		</button>
		<button
			type="button"
			onclick={() => (activeTab = 'leaderboard')}
			class="rounded-xl py-2 transition {activeTab === 'leaderboard'
				? 'bg-accent text-white shadow-2xs'
				: 'text-zinc-500 hover:bg-zinc-50 hover:text-zinc-800'}"
		>
			{t(lang, 'Peringkat', 'Leaderboard')}
		</button>
		<button
			type="button"
			onclick={() => (activeTab = 'find')}
			class="rounded-xl py-2 transition {activeTab === 'find'
				? 'bg-accent text-white shadow-2xs'
				: 'text-zinc-500 hover:bg-zinc-50 hover:text-zinc-800'}"
		>
			{t(lang, 'Cari', 'Find')}
		</button>
	</div>

	{#if activeTab === 'feed'}
		{#if feed.length === 0}
			<section class="rounded-2xl border-2 border-dashed border-zinc-200 bg-white p-7 text-center space-y-2.5">
				<div class="mx-auto flex justify-center">
					<Mascot mood="waving" size="lg" label={t(lang, 'Kutu menyapa sobat', 'Kutu waving to friends')} />
				</div>
				<div class="space-y-1">
					<h2 class="text-sm font-extrabold text-zinc-900">
						{t(lang, 'Kabar sobat masih sepi', 'Your sobat feed is quiet')}
					</h2>
					<p class="text-xs font-medium text-zinc-500">
						{t(lang, 'Ikuti beberapa sobat atau catat sesi bacamu untuk melihat pembaruan di sini.', 'Follow a few sobat or log a reading session to see updates here.')}
					</p>
				</div>
				<button
					type="button"
					onclick={() => (activeTab = 'find')}
					class="btn-tactile inline-flex items-center gap-1.5 rounded-xl border-teal-900 bg-accent px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-accent-hover"
				>
					<span>{t(lang, 'Cari Sobat', 'Find Sobat')}</span>
					<Icon name="arrow-right" class="h-3.5 w-3.5" />
				</button>
			</section>
		{:else}
			<div class="space-y-3.5">
				{#each feed as item (item.activityKey)}
					{@const iconMeta = resolveActivityIcon(item.badgeEmoji)}
					<article class="rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs">
						<div class="flex items-start justify-between gap-4">
							<div class="space-y-2 min-w-0">
								<a href="/u/{item.userId}" class="group flex items-center gap-3">
									<div
										class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-black text-white shadow-2xs"
										style="background-color: {item.avatarBg}"
										aria-hidden="true"
									>
										{item.avatarInitials}
									</div>
									<div class="min-w-0">
										<h2 class="truncate text-sm font-extrabold text-zinc-900 leading-tight transition group-hover:text-accent">
											{item.userName}
											{#if item.isSelf}
												<span class="ml-1 rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold text-zinc-500">
													{t(lang, 'Kamu', 'You')}
												</span>
											{/if}
										</h2>
										<p class="text-xs font-medium text-zinc-400">{item.timeAgo}</p>
									</div>
								</a>

								<p class="text-sm font-semibold text-zinc-800">{item.message}</p>
								{#if item.subtext}
									<p class="text-xs font-medium text-zinc-500 italic">“{item.subtext}”</p>
								{/if}
							</div>

							<div class="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl {iconMeta.tone}">
								<Icon name={iconMeta.name} class="h-6 w-6" />
							</div>
						</div>

						<div class="mt-4 flex items-center justify-between border-t border-zinc-100 pt-3">
							<button
								type="button"
								disabled={busyKey === item.activityKey}
								onclick={() => handleCelebrate(item.activityKey)}
								class="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border-2 px-3.5 py-1.5 text-xs font-extrabold tracking-wide uppercase transition-all active:scale-95 disabled:opacity-60 {item.hasCelebrated
									? 'border-accent/30 bg-accent-subtle text-accent'
									: 'border-zinc-200 bg-white text-zinc-700 hover:border-accent/30 hover:bg-zinc-50'}"
							>
								<Icon name="heart" class="h-3.5 w-3.5" filled={item.hasCelebrated} />
								<span>{item.hasCelebrated ? t(lang, 'Diapresiasi', 'Cheered') : t(lang, 'Apresiasi', 'Cheer')}</span>
							</button>

							<div class="inline-flex items-center gap-1.5 text-xs font-bold text-zinc-400">
								<Icon name="heart" class="h-3.5 w-3.5 text-accent" filled={item.celebrations > 0} />
								<span>{item.celebrations}</span>
							</div>
						</div>
					</article>
				{/each}
			</div>
		{/if}
	{:else if activeTab === 'leaderboard'}
		<section class="space-y-3">
			<div class="flex items-center justify-between px-1">
				<h2 class="text-xs font-extrabold tracking-wider text-zinc-400 uppercase">
					{t(lang, '7 Hari Terakhir · Lingkaranmu', 'Last 7 Days · Your Circle')}
				</h2>
				{#if followingCount === 0}
					<button
						type="button"
						onclick={() => (activeTab = 'find')}
						class="text-xs font-extrabold text-accent hover:underline"
					>
						{t(lang, '+ Tambah sobat', '+ Add sobat')}
					</button>
				{/if}
			</div>

			{#if leaderboard.length === 0}
				<div class="rounded-2xl border-2 border-dashed border-zinc-200 bg-white p-7 text-center space-y-2">
					<div class="mx-auto flex justify-center">
						<Mascot mood="waving" size="md" label={t(lang, 'Peringkat belum terisi', 'Empty leaderboard')} />
					</div>
					<p class="text-xs font-semibold text-zinc-500">
						{t(lang, 'Belum ada data peringkat minggu ini.', 'No leaderboard activity yet this week.')}
					</p>
				</div>
			{:else}
				<div class="space-y-2.5">
					{#each leaderboard as row, i (row.userId)}
						<div
							class="flex items-center justify-between rounded-2xl border p-3.5 shadow-xs {row.isSelf
								? 'border-accent/40 bg-accent-subtle/60'
								: 'border-zinc-200/90 bg-white'}"
						>
							<a href="/u/{row.userId}" class="group flex min-w-0 items-center gap-3">
								<div
									class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-black {i === 0
										? 'bg-amber-400 text-amber-950'
										: i === 1
											? 'bg-zinc-300 text-zinc-800'
											: i === 2
												? 'bg-amber-700/20 text-amber-800'
												: 'bg-zinc-100 text-zinc-500'}"
								>
									{i + 1}
								</div>
								<div
									class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-black text-white"
									style="background-color: {row.avatarBg}"
									aria-hidden="true"
								>
									{row.avatarInitials}
								</div>
								<div class="min-w-0">
									<div class="truncate text-sm font-extrabold text-zinc-900 transition group-hover:text-accent">
										{row.userName}
										{#if row.isSelf}
											<span class="ml-1 text-[11px] font-bold text-accent">({t(lang, 'Kamu', 'You')})</span>
										{/if}
									</div>
									<div class="flex items-center gap-2.5 text-xs font-semibold text-zinc-400">
										<span class="inline-flex items-center gap-1">
											<Icon name="flame" class="h-3.5 w-3.5 text-reward" />
											{row.streakDays} {t(lang, 'hr', 'd')}
										</span>
										<span class="inline-flex items-center gap-1">
											<Icon name="book-open" class="h-3.5 w-3.5 text-accent" />
											{row.booksFinished} {t(lang, 'selesai', 'finished')}
										</span>
									</div>
								</div>
							</a>

							<div class="text-right shrink-0 pl-3">
								<div class="text-sm font-black text-zinc-900">{row.weeklyPages} {t(lang, 'hlm', 'p')}</div>
								<div class="text-[10px] font-bold text-zinc-400 uppercase">{t(lang, '7 hari', '7 days')}</div>
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</section>
	{:else}
		<section class="space-y-3.5">
			<div class="relative">
				<span class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-zinc-400">
					<Icon name="search" class="h-4 w-4" />
				</span>
				<input
					type="search"
					bind:value={searchQuery}
					placeholder={t(lang, 'Cari sobat berdasarkan nama...', 'Search sobat by name...')}
					class="w-full rounded-2xl border-2 border-zinc-200 bg-white py-2.5 pr-4 pl-10 text-sm font-semibold text-zinc-900 focus:border-accent focus:outline-none"
				/>
			</div>

			{#if filteredDirectory.length === 0}
				<div class="rounded-2xl border-2 border-dashed border-zinc-200 bg-white p-6 text-center space-y-2">
					<div class="mx-auto flex justify-center">
						<Mascot mood="thinking" size="md" label={t(lang, 'Kutu mencari sobat', 'Kutu searching for sobat')} />
					</div>
					<p class="text-xs font-bold text-zinc-400">
						{searchQuery.trim()
							? t(lang, `Tidak ada sobat yang cocok dengan “${searchQuery.trim()}”.`, `No sobat matched “${searchQuery.trim()}”.`)
							: t(lang, 'Belum ada pembaca lain yang terdaftar.', 'No other readers found yet.')}
					</p>
				</div>
			{:else}
				<div class="space-y-2.5">
					{#each filteredDirectory as mate (mate.userId)}
						<div class="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200/90 bg-white p-3.5 shadow-xs">
							<a href="/u/{mate.userId}" class="group flex min-w-0 items-center gap-3">
								<div
									class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-xs font-black text-white"
									style="background-color: {mate.avatarBg}"
									aria-hidden="true"
								>
									{mate.avatarInitials}
								</div>
								<div class="min-w-0">
									<div class="truncate text-sm font-extrabold text-zinc-900 transition group-hover:text-accent">
										{mate.userName}
									</div>
									<div class="flex items-center gap-2.5 text-xs font-semibold text-zinc-400">
										<span class="inline-flex items-center gap-1">
											<Icon name="flame" class="h-3.5 w-3.5 text-reward" />
											{mate.streakDays} {t(lang, 'hr', 'd')}
										</span>
										<span class="inline-flex items-center gap-1">
											<Icon name="book-open" class="h-3.5 w-3.5 text-accent" />
											{mate.booksFinished} {t(lang, 'selesai', 'finished')}
										</span>
									</div>
									{#if mate.currentBookTitle}
										<div class="truncate text-[11px] font-bold text-accent">
											{t(lang, 'Membaca:', 'Reading:')} {mate.currentBookTitle}
										</div>
									{/if}
								</div>
							</a>

							<button
								type="button"
								disabled={busyKey === mate.userId}
								onclick={() => handleFollow(mate.userId)}
								class="inline-flex shrink-0 items-center gap-1 rounded-xl border-2 px-3.5 py-2 text-xs font-extrabold transition disabled:opacity-60 {mate.isFollowing
									? 'border-accent/30 bg-accent-subtle text-accent hover:border-red-200 hover:bg-red-50 hover:text-red-600'
									: 'border-accent bg-accent text-white hover:bg-accent-hover'}"
							>
								<Icon name={mate.isFollowing ? 'check' : 'plus'} class="h-3.5 w-3.5" />
								<span>{mate.isFollowing ? t(lang, 'Mengikuti', 'Following') : t(lang, 'Ikuti', 'Follow')}</span>
							</button>
						</div>
					{/each}
				</div>
			{/if}
		</section>
	{/if}
</div>
