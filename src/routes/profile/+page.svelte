<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import { AVATAR_OPTIONS, normalizeAvatar, type AvatarId } from '$lib/avatar';
	import {
		generateReadingHabitInsight,
		getStoredGeminiKey,
		readAiCache,
		writeAiCache,
		type ReadingHabitInsight
	} from '$lib/ai/gemini';
	import type { PageProps } from './$types';
	import BadgesRow from '$lib/components/BadgesRow.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Mascot from '$lib/components/Mascot.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import ProgressBar from '$lib/components/ProgressBar.svelte';
	import UserAvatar from '$lib/components/UserAvatar.svelte';

	let { data }: PageProps = $props();

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let avatar = $derived<AvatarId>(normalizeAvatar(page.data.avatar));
	let locale = $derived(lang === 'id' ? 'id-ID' : 'en-US');
	let stats = $derived(data.stats);
	let challenge = $derived(data.challenge);
	let badges = $derived(data.badges);
	let books = $derived(data.books);
	let recentSessions = $derived(data.recentSessions);

	let bookTitleMap = $derived(new Map(books.map((b) => [b.id, b.title])));
	let xpInCurrentTier = $derived(stats.totalXp % 200);
	let completedBooksCount = $derived(books.filter((b) => b.status === 'completed').length);
	let topGenres = $derived.by(() => {
		const counts = new Map<string, number>();
		for (const b of books) {
			if (b.genre) counts.set(b.genre, (counts.get(b.genre) ?? 0) + 1);
		}
		return [...counts.entries()]
			.sort((a, b) => b[1] - a[1])
			.slice(0, 3)
			.map(([g]) => g);
	});

	// Blur Modals: Avatar Picker & Annual Challenge Editor
	let showAvatarModal = $state(false);
	let savingAvatar = $state(false);
	let showChallengeModal = $state(false);
	let editTargetBooks = $state(12);
	let editTargetPages = $state(3600);
	let savingChallenge = $state(false);
	let modalError = $state<string | null>(null);
	let toastMsg = $state<string | null>(null);

	function openChallengeModal() {
		editTargetBooks = challenge.targetBooks || 12;
		editTargetPages = challenge.targetPages || 3600;
		modalError = null;
		showChallengeModal = true;
	}

	async function handleSelectAvatar(nextAvatar: AvatarId) {
		if (savingAvatar) return;
		savingAvatar = true;
		modalError = null;
		try {
			const res = await fetch('/api/settings', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ avatar: nextAvatar })
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				modalError = json.error ?? t(lang, 'Gagal mengganti foto profil.', 'Could not update avatar.');
				return;
			}
			await invalidateAll();
			showAvatarModal = false;
			toastMsg = t(lang, 'Foto profil diperbarui!', 'Profile picture updated!');
		} catch {
			modalError = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			savingAvatar = false;
		}
	}

	async function handleSaveChallenge(e: SubmitEvent) {
		e.preventDefault();
		savingChallenge = true;
		modalError = null;
		try {
			const res = await fetch('/api/settings', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					targetBooks: Number(editTargetBooks),
					targetPages: Number(editTargetPages)
				})
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				modalError = json.error ?? t(lang, 'Gagal memperbarui target.', 'Could not update target.');
				return;
			}
			await invalidateAll();
			showChallengeModal = false;
			toastMsg = t(lang, 'Target tantangan tahunan diperbarui!', 'Annual reading challenge updated!');
		} catch {
			modalError = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			savingChallenge = false;
		}
	}

	// Auto-cached Kutu AI Reading Habit Insight (distinct violet/indigo palette)
	let geminiKey = $state('');
	let habitInsight = $state<ReadingHabitInsight | null>(null);
	let loadingHabitAi = $state(false);
	let habitAiError = $state<string | null>(null);

	let habitCacheKey = $derived(
		`kb_ai_habit_${lang}_${stats.totalXp}_${stats.streakDays}_${challenge.completedPages}_${completedBooksCount}`
	);

	async function loadHabitInsight(force = false) {
		if (!geminiKey || loadingHabitAi) return;
		if (!force) {
			const cached = readAiCache<ReadingHabitInsight>(habitCacheKey);
			if (cached) {
				habitInsight = cached;
				return;
			}
		}

		loadingHabitAi = true;
		habitAiError = null;
		try {
			const res = await generateReadingHabitInsight({
				apiKey: geminiKey,
				userName: stats.userName ?? 'Pembaca',
				streakDays: stats.streakDays,
				longestStreak: stats.longestStreak ?? stats.streakDays,
				totalXp: stats.totalXp,
				currentLevel: stats.currentLevel,
				totalPagesRead: challenge.completedPages,
				completedBooks: completedBooksCount,
				targetBooks: challenge.targetBooks,
				targetPages: challenge.targetPages,
				topGenres,
				lang
			});
			if (!res.ok || !res.insight) {
				habitAiError = res.error ?? t(lang, 'Kutu AI belum bisa merespons.', 'Kutu AI could not respond.');
				return;
			}
			habitInsight = res.insight;
			writeAiCache(habitCacheKey, res.insight);
		} finally {
			loadingHabitAi = false;
		}
	}

	onMount(() => {
		const key = getStoredGeminiKey();
		if (key) {
			geminiKey = key;
			void loadHabitInsight(false);
		}
	});

	function formatShortDate(iso: string): string {
		const d = new Date(`${iso}T00:00:00Z`);
		if (Number.isNaN(d.getTime())) return iso;
		return d.toLocaleDateString(locale, { day: 'numeric', month: 'short', timeZone: 'UTC' });
	}
</script>

<svelte:head>
	<title>{t(lang, 'Kamu | Kutubuku', 'You | Kutubuku')}</title>
</svelte:head>

<div class="space-y-6">
	<!-- Page Header -->
	<div class="flex flex-wrap items-start justify-between gap-2">
		<div>
			<h1 class="text-xl font-extrabold tracking-tight text-zinc-900">
				{t(lang, 'Kamu', 'You')}
			</h1>
			<p class="text-xs font-medium text-zinc-500">
				{t(lang, 'Pusat progres pribadimu: avatar, statistik, target tahunan, dan lencana.', 'Your personal reading hub: avatar, stats, annual goal, and badges.')}
			</p>
		</div>

		<a
			href="/u/{stats.id}"
			class="inline-flex shrink-0 items-center gap-1.5 rounded-xl border-2 border-accent/30 bg-accent-subtle px-3 py-1.5 text-xs font-extrabold text-accent-text transition hover:bg-accent-muted"
		>
			<Icon name="share" class="h-3.5 w-3.5" />
			<span>{t(lang, 'Lihat Profil', 'View Profile')}</span>
		</a>
	</div>

	{#if toastMsg}
		<div class="flex items-center justify-between gap-2 rounded-2xl border border-accent/30 bg-accent-subtle px-4 py-2.5 text-xs font-bold text-accent-text">
			<span class="inline-flex items-center gap-2">
				<Icon name="check-circle" class="h-4 w-4 shrink-0 text-accent" />
				<span>{toastMsg}</span>
			</span>
			<button type="button" onclick={() => (toastMsg = null)} aria-label={t(lang, 'Tutup', 'Close')}>
				<Icon name="x" class="h-4 w-4" />
			</button>
		</div>
	{/if}

	<!-- Personal Hub Header Card -->
	<section class="overflow-hidden rounded-3xl border border-zinc-200/90 bg-white shadow-xs">
		<div class="bg-gradient-to-r from-teal-800 to-emerald-900 p-5 text-white">
			<div class="flex items-center gap-4">
				<button
					type="button"
					onclick={() => {
						modalError = null;
						showAvatarModal = true;
					}}
					title={t(lang, 'Ganti foto profil', 'Change profile picture')}
					aria-label={t(lang, 'Ganti foto profil', 'Change profile picture')}
					class="group relative shrink-0 rounded-2xl transition hover:scale-105"
				>
					<UserAvatar {avatar} userName={stats.userName} size="lg" variant="dark" />
					<span class="absolute -right-1 -bottom-1 flex h-6 w-6 items-center justify-center rounded-full border-2 border-teal-900 bg-white text-teal-800 shadow-xs">
						<Icon name="pencil" class="h-3 w-3" />
					</span>
				</button>

				<div class="min-w-0 flex-1">
					<h2 class="truncate text-lg font-black text-white">
						{stats.userName ?? t(lang, 'Pembaca', 'Reader')}
					</h2>
					<p class="text-xs font-semibold text-teal-100/85">
						Level {stats.currentLevel}
					</p>
				</div>
			</div>
		</div>

		<div class="p-5 space-y-4">
			<ProgressBar
				value={xpInCurrentTier}
				max={200}
				sublabel="{xpInCurrentTier} / 200 XP {t(lang, `menuju Level ${stats.currentLevel + 1}`, `to Level ${stats.currentLevel + 1}`)}"
				heightClass="h-2"
			/>

			<div class="grid grid-cols-2 gap-2.5 pt-1 sm:grid-cols-4">
				<div class="rounded-2xl border border-zinc-100 bg-zinc-50 p-3 text-center">
					<div class="flex items-center justify-center gap-1 text-lg font-black text-zinc-900">
						<Icon name="flame" class="h-4 w-4 text-reward" filled />
						<span>{stats.streakDays}</span>
					</div>
					<div class="mt-0.5 text-[10px] font-bold text-zinc-400 uppercase">{t(lang, 'Streak Hari', 'Day Streak')}</div>
				</div>
				<div class="rounded-2xl border border-zinc-100 bg-zinc-50 p-3 text-center">
					<div class="flex items-center justify-center gap-1 text-lg font-black text-zinc-900">
						<Icon name="zap" class="h-4 w-4 text-accent" filled />
						<span>{stats.totalXp.toLocaleString(locale)}</span>
					</div>
					<div class="mt-0.5 text-[10px] font-bold text-zinc-400 uppercase">Total XP</div>
				</div>
				<div class="rounded-2xl border border-zinc-100 bg-zinc-50 p-3 text-center">
					<div class="flex items-center justify-center gap-1 text-lg font-black text-zinc-900">
						<Icon name="file-text" class="h-4 w-4 text-emerald-600" />
						<span>{challenge.completedPages.toLocaleString(locale)}</span>
					</div>
					<div class="mt-0.5 text-[10px] font-bold text-zinc-400 uppercase">{t(lang, 'Halaman', 'Pages')}</div>
				</div>
				<div class="rounded-2xl border border-zinc-100 bg-zinc-50 p-3 text-center">
					<div class="flex items-center justify-center gap-1 text-lg font-black text-zinc-900">
						<Icon name="book-open" class="h-4 w-4 text-teal-700" />
						<span>{completedBooksCount}</span>
					</div>
					<div class="mt-0.5 text-[10px] font-bold text-zinc-400 uppercase">{t(lang, 'Selesai', 'Finished')}</div>
				</div>
			</div>
		</div>
	</section>

	<!-- Subtle Auto-Cached Kutu AI Reading Habit Insight (Gemini Blue Palette) -->
	<section class="rounded-3xl border-2 border-ai-muted bg-gradient-to-br from-ai-subtle/85 via-white to-sky-50/45 p-4.5 shadow-xs space-y-3">
		{#if geminiKey}
			<div class="flex items-start justify-between gap-2.5">
				<div class="flex items-center gap-2.5">
					<span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-ai text-white shadow-2xs">
						<Icon name="gemini" class="h-4 w-4" />
					</span>
					<div>
						<span class="text-[10px] font-extrabold tracking-wider text-ai uppercase">
							{t(lang, 'Wawasan Kebiasaan Kutu AI', 'Kutu AI Habit Insight')}
						</span>
						{#if habitInsight}
							<h2 class="text-sm font-black text-ai-text">{habitInsight.personaTitle}</h2>
						{/if}
					</div>
				</div>
				<div class="flex items-center gap-1.5">
					<a
						href="/ai"
						class="inline-flex items-center gap-1 rounded-xl bg-ai px-2.5 py-1.5 text-[11px] font-extrabold text-white transition hover:bg-ai-hover"
					>
						<span>{t(lang, 'Tanya Kutu AI', 'Ask Kutu AI')}</span>
						<Icon name="arrow-right" class="h-3 w-3" />
					</a>
					<button
						type="button"
						disabled={loadingHabitAi}
						onclick={() => loadHabitInsight(true)}
						title={t(lang, 'Segarkan wawasan AI', 'Refresh AI insight')}
						aria-label={t(lang, 'Segarkan wawasan AI', 'Refresh AI insight')}
						class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-ai-muted bg-white text-ai transition hover:bg-ai hover:text-white disabled:opacity-45"
					>
						<Icon name="rotate-ccw" class="h-3.5 w-3.5" />
					</button>
				</div>
			</div>

			{#if loadingHabitAi && !habitInsight}
				<p class="text-xs font-semibold text-ai-text/70">
					{t(lang, 'Merangkum pola bacamu dari database...', 'Summarizing your reading habits...')}
				</p>
			{:else if habitAiError}
				<p class="text-xs font-semibold text-red-700">{habitAiError}</p>
			{:else if habitInsight}
				<p class="text-xs font-medium leading-relaxed text-zinc-700">{habitInsight.summary}</p>
				<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
					{#if habitInsight.strength}
						<div class="rounded-xl border border-ai-muted bg-white p-2.5 text-xs">
							<span class="block text-[10px] font-extrabold text-ai uppercase">
								{t(lang, 'Kekuatanmu', 'Your Strength')}
							</span>
							<p class="mt-0.5 font-bold text-zinc-800">{habitInsight.strength}</p>
						</div>
					{/if}
					{#if habitInsight.nextMilestone}
						<div class="rounded-xl border border-ai-muted bg-white p-2.5 text-xs">
							<span class="block text-[10px] font-extrabold text-ai uppercase">
								{t(lang, 'Langkah Berikutnya', 'Next Milestone')}
							</span>
							<p class="mt-0.5 font-bold text-zinc-800">{habitInsight.nextMilestone}</p>
						</div>
					{/if}
				</div>
			{/if}
		{:else}
			<div class="flex flex-wrap items-center justify-between gap-2 text-xs">
				<span class="inline-flex items-center gap-2 font-bold text-ai-text/80">
					<span class="flex h-6 w-6 items-center justify-center rounded-lg bg-ai text-white">
						<Icon name="gemini" class="h-3.5 w-3.5" />
					</span>
					<span>{t(lang, 'Pasang Gemini Key untuk melihat analisis kebiasaan bacamu oleh Kutu AI.', 'Add a Gemini key to unlock Kutu AI reading habit insights.')}</span>
				</span>
				<a href="/ai" class="inline-flex items-center gap-1 font-extrabold text-ai hover:underline">
					<span>{t(lang, 'Buka Kutu AI', 'Open Kutu AI')}</span>
					<Icon name="arrow-right" class="h-3.5 w-3.5" />
				</a>
			</div>
		{/if}
	</section>

	<!-- Annual Reading Challenge Card (Editable via Blur Modal) -->
	<section class="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs space-y-3.5">
		<div class="flex items-center justify-between gap-2">
			<div class="flex items-center gap-2">
				<span class="flex h-8 w-8 items-center justify-center rounded-xl bg-reward-subtle text-reward">
					<Icon name="trophy" class="h-4 w-4" />
				</span>
				<h2 class="text-sm font-extrabold text-zinc-900">
					{t(lang, `Tantangan Baca ${challenge.challengeYear}`, `${challenge.challengeYear} Reading Challenge`)}
				</h2>
			</div>
			<div class="flex items-center gap-2">
				<span class="shrink-0 rounded-lg bg-reward-subtle px-2.5 py-1 text-[11px] font-extrabold text-reward-text">
					{challenge.completedBooks} / {challenge.targetBooks} {t(lang, 'Buku', 'Books')}
				</span>
				<button
					type="button"
					onclick={openChallengeModal}
					class="inline-flex items-center gap-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-[11px] font-extrabold text-zinc-600 transition hover:border-accent hover:text-accent"
				>
					<Icon name="pencil" class="h-3 w-3" />
					<span>{t(lang, 'Ubah', 'Edit')}</span>
				</button>
			</div>
		</div>

		<ProgressBar
			value={challenge.completedBooks}
			max={challenge.targetBooks}
			sublabel={t(
				lang,
				`Target Buku Tahunan: ${challenge.completedBooks} dari ${challenge.targetBooks} buku selesai`,
				`Annual Book Target: ${challenge.completedBooks} of ${challenge.targetBooks} books finished`
			)}
			heightClass="h-2"
		/>

		<ProgressBar
			value={challenge.completedPages}
			max={challenge.targetPages}
			sublabel={t(
				lang,
				`Target Halaman Tahunan: ${challenge.completedPages.toLocaleString(locale)} dari ${challenge.targetPages.toLocaleString(locale)} halaman terbaca`,
				`Annual Page Target: ${challenge.completedPages.toLocaleString(locale)} of ${challenge.targetPages.toLocaleString(locale)} pages read`
			)}
			heightClass="h-2"
		/>
	</section>

	<!-- Badges & Milestones -->
	<section aria-label={t(lang, 'Lencana dan pencapaian', 'Badges and milestones')}>
		<BadgesRow {badges} />
	</section>

	<!-- Recent Logs -->
	<section class="space-y-3">
		<div class="flex items-center gap-3">
			<div class="h-px flex-1 bg-zinc-200"></div>
			<h2 class="text-xs font-extrabold tracking-wider text-zinc-400 uppercase">
				{t(lang, 'Catatan Baca Terbaru', 'Recent Progress Logs')}
			</h2>
			<div class="h-px flex-1 bg-zinc-200"></div>
		</div>

		{#if recentSessions.length === 0}
			<div class="rounded-2xl border-2 border-dashed border-zinc-200 bg-white p-6 text-center space-y-2">
				<div class="mx-auto flex justify-center">
					<Mascot mood="sleepy" size="md" label={t(lang, 'Kutu menunggu catatan baca', 'Kutu waiting for reading logs')} />
				</div>
				<p class="text-xs font-semibold text-zinc-400">
					{t(lang, 'Belum ada sesi baca tercatat.', 'No reading sessions logged yet.')}
				</p>
			</div>
		{:else}
			<ul class="space-y-2">
				{#each recentSessions as session (session.id)}
					{@const bookTitle = bookTitleMap.get(session.bookId)}
					<li>
						<a
							href="/books/{session.bookId}"
							class="flex items-start justify-between gap-3 rounded-2xl border border-zinc-200/90 bg-white px-4 py-3 text-xs shadow-xs transition hover:border-accent/35 hover:shadow-sm"
						>
							<div class="min-w-0 flex-1 space-y-0.5">
								{#if bookTitle}
									<div class="truncate text-[11px] font-extrabold text-accent">
										{bookTitle}
									</div>
								{/if}
								<div class="font-extrabold text-zinc-900">
									+{session.pagesRead} {t(lang, 'halaman dibaca', 'pages read')}
									{#if session.startPage !== undefined && session.currentPage !== undefined}
										<span class="font-semibold text-zinc-400">
											({t(lang, 'hlm.', 'p.')} {session.startPage} → {session.currentPage})
										</span>
									{/if}
								</div>
								{#if session.notes}
									<p class="truncate text-zinc-500">“{session.notes}”</p>
								{/if}
							</div>
							<span class="shrink-0 font-bold text-zinc-400">{formatShortDate(session.loggedAt)}</span>
						</a>
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</div>

<!-- Blur Modal: Choose Kutu SVG Avatar -->
<Modal
	open={showAvatarModal}
	title={t(lang, 'Pilih Foto Profil Kutu', 'Choose Kutu Profile Picture')}
	subtitle={t(lang, 'Ketuk salah satu karakter Kutu atau inisial namamu.', 'Tap any Kutu illustration or your initials.')}
	onClose={() => (showAvatarModal = false)}
>
	{#if modalError}
		<div class="mb-3 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
			<Icon name="alert-triangle" class="h-4 w-4 shrink-0" />
			<span>{modalError}</span>
		</div>
	{/if}

	<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
		{#each AVATAR_OPTIONS as opt (opt.id)}
			{@const picked = avatar === opt.id}
			<button
				type="button"
				disabled={savingAvatar}
				onclick={() => handleSelectAvatar(opt.id)}
				class="relative flex flex-col items-center gap-1.5 rounded-2xl border-2 p-3 text-center transition disabled:opacity-60 {picked
					? 'border-accent bg-accent-subtle text-accent-text shadow-2xs'
					: 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50'}"
			>
				{#if picked}
					<span class="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent text-white">
						<Icon name="check" class="h-2.5 w-2.5" strokeWidth={3} />
					</span>
				{/if}
				<UserAvatar avatar={opt.id} userName={stats.userName} size="sm" />
				<span class="text-[11px] font-extrabold leading-tight">
					{lang === 'id' ? opt.labelId : opt.labelEn}
				</span>
			</button>
		{/each}
	</div>
</Modal>

<!-- Blur Modal: Edit Annual Reading Challenge -->
<Modal
	open={showChallengeModal}
	title={t(lang, `Ubah Target ${challenge.challengeYear}`, `Edit ${challenge.challengeYear} Target`)}
	subtitle={t(lang, 'Sesuaikan target buku dan halaman tahunanmu.', 'Adjust your annual books and pages reading challenge.')}
	maxWidthClass="max-w-md"
	onClose={() => (showChallengeModal = false)}
>
	<form onsubmit={handleSaveChallenge} class="space-y-4">
		{#if modalError}
			<div class="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
				<Icon name="alert-triangle" class="h-4 w-4 shrink-0" />
				<span>{modalError}</span>
			</div>
		{/if}

		<div class="grid grid-cols-2 gap-3">
			<label class="block space-y-1">
				<span class="text-xs font-extrabold text-zinc-700">{t(lang, 'Target Buku', 'Target Books')}</span>
				<input
					type="number"
					min="1"
					max="365"
					required
					bind:value={editTargetBooks}
					class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm font-extrabold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
				/>
			</label>
			<label class="block space-y-1">
				<span class="text-xs font-extrabold text-zinc-700">{t(lang, 'Target Halaman', 'Target Pages')}</span>
				<input
					type="number"
					min="100"
					step="1"
					required
					bind:value={editTargetPages}
					class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm font-extrabold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
				/>
			</label>
		</div>

		<button
			type="submit"
			disabled={savingChallenge}
			class="btn-tactile flex min-h-[46px] w-full items-center justify-center rounded-2xl border-teal-900 bg-accent px-4 py-2.5 text-xs font-extrabold tracking-wider text-white uppercase hover:bg-accent-hover disabled:opacity-50"
		>
			{savingChallenge ? t(lang, 'Menyimpan...', 'Saving...') : t(lang, 'Simpan Target', 'Save Target')}
		</button>
	</form>
</Modal>
