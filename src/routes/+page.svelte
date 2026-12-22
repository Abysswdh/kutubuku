<script lang="ts">
	import { onMount } from 'svelte';
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import {
		generateDailyFocusInsight,
		getStoredGeminiKey,
		readAiCache,
		writeAiCache,
		type DailyFocusInsight
	} from '$lib/ai/gemini';
	import type { PageProps } from './$types';
	import BookCard from '$lib/components/BookCard.svelte';
	import BookCover from '$lib/components/BookCover.svelte';
	import ConfettiBurst from '$lib/components/ConfettiBurst.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Mascot from '$lib/components/Mascot.svelte';
	import ProgressBar from '$lib/components/ProgressBar.svelte';
	import ProgressRing from '$lib/components/ProgressRing.svelte';

	let { data }: PageProps = $props();

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let locale = $derived(lang === 'id' ? 'id-ID' : 'en-US');
	let stats = $derived(data.stats);
	let dailyGoal = $derived(data.dailyGoal);
	let currentlyReading = $derived(data.currentlyReading);
	let todayTasks = $derived(data.todayTasks ?? []);
	let upcomingWeek = $derived(data.upcomingWeek ?? []);
	let challenge = $derived(data.challenge);
	let sobatPreview = $derived(data.sobatPreview ?? []);
	let books = $derived(data.books);

	let readingBooks = $derived(books.filter((b) => b.status === 'reading'));
	let bookMap = $derived(new Map(books.map((b) => [b.id, b])));

	let dowShorts = $derived(
		lang === 'id'
			? ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab']
			: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
	);

	let isGoalReached = $derived(
		Boolean(stats && dailyGoal && stats.todayPagesRead >= dailyGoal.targetPages)
	);
	let pagesRemaining = $derived(
		stats && dailyGoal ? Math.max(0, dailyGoal.targetPages - stats.todayPagesRead) : 0
	);

	// Subtle auto-cached Kutu AI Daily Focus widget (Gemini Blue palette)
	let geminiKey = $state('');
	let aiInsight = $state<DailyFocusInsight | null>(null);
	let loadingAi = $state(false);
	let aiError = $state<string | null>(null);

	let aiCacheKey = $derived(
		stats && dailyGoal
			? `kb_ai_home_${lang}_${data.todayIso}_${stats.todayPagesRead}_${stats.streakDays}_${todayTasks.map((x) => `${x.bookId}:${x.status}`).join(',')}`
			: ''
	);

	async function loadDailyAiInsight(force = false) {
		if (!geminiKey || !stats || !dailyGoal || loadingAi) return;
		if (!force && aiCacheKey) {
			const cached = readAiCache<DailyFocusInsight>(aiCacheKey);
			if (cached) {
				aiInsight = cached;
				return;
			}
		}

		loadingAi = true;
		aiError = null;
		try {
			const res = await generateDailyFocusInsight({
				apiKey: geminiKey,
				userName: stats.userName ?? 'Pembaca',
				todayPagesRead: stats.todayPagesRead,
				dailyTargetPages: dailyGoal.targetPages,
				streakDays: stats.streakDays,
				todayScheduled: todayTasks.map((task) => ({
					title: task.bookTitle,
					targetPages: task.targetPages,
					status: task.status
				})),
				readingBooks: readingBooks.map((b) => ({
					title: b.title,
					currentPage: b.currentPage,
					totalPages: b.totalPages
				})),
				lang
			});
			if (!res.ok || !res.insight) {
				aiError = res.error ?? t(lang, 'Kutu AI sedang tidak tersedia.', 'Kutu AI is temporarily unavailable.');
				return;
			}
			aiInsight = res.insight;
			if (aiCacheKey) {
				writeAiCache(aiCacheKey, res.insight);
			}
		} finally {
			loadingAi = false;
		}
	}

	onMount(() => {
		if (data.isGuest) return;
		const key = getStoredGeminiKey();
		if (key) {
			geminiKey = key;
			void loadDailyAiInsight(false);
		}
	});

	let firstName = $derived((stats?.userName ?? '').trim().split(/\s+/)[0] || '');
	let matchedFocusBook = $derived.by(() => {
		if (!aiInsight?.focusBookTitle) return null;
		const target = aiInsight.focusBookTitle.toLowerCase();
		return books.find((b) => b.title.toLowerCase() === target) ?? null;
	});
</script>

{#if data.isGuest}
	<!-- Public Guest Landing Page -->
	<div class="space-y-10 py-2">
		<section class="relative overflow-hidden rounded-3xl bg-gradient-to-br from-teal-900 via-teal-800 to-emerald-950 p-8 text-center text-white shadow-lg md:p-12">
			<div class="pointer-events-none absolute -top-24 -right-24 h-64 w-64 rounded-full bg-teal-400/15 blur-3xl"></div>
			<div class="pointer-events-none absolute -bottom-24 -left-24 h-64 w-64 rounded-full bg-amber-400/10 blur-3xl"></div>

			<div class="relative space-y-4">
				<div class="mx-auto flex justify-center drop-shadow-[0_12px_24px_rgba(0,0,0,0.22)]">
					<Mascot mood="waving" size="xl" label={t(lang, 'Kutu menyapa', 'Kutu waving')} />
				</div>

				<div class="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-extrabold text-teal-100">
					<Icon name="book-open" class="h-3.5 w-3.5 text-teal-300" />
					<span>{t(lang, 'Jurnal & Jadwal Baca Harian', 'Gamified Reading Journal')}</span>
				</div>

				<h1 class="mx-auto max-w-xl text-3xl font-black tracking-tight text-white md:text-4xl">
					{t(lang, 'Tuntaskan buku yang sudah ada di rakmu.', 'Finish the books sitting on your shelf.')}
				</h1>

				<p class="mx-auto max-w-lg text-sm font-medium leading-relaxed text-teal-100/85">
					{t(
						lang,
						'Kutubuku mengubah koleksi buku fisik maupun digitalmu jadi kebiasaan baca harian, lengkap dengan stopwatch baca, target realistis, streak, dan dukungan Sobat.',
						'Kutubuku turns the physical and digital books you already own into a daily reading habit, with a reading stopwatch, realistic schedules, streaks, and Sobat cheering you on.'
					)}
				</p>

				<div class="flex flex-wrap items-center justify-center gap-3 pt-2">
					<a
						href="/auth"
						class="btn-tactile inline-flex items-center gap-2 rounded-2xl border-teal-200 bg-white px-6 py-3 text-sm font-extrabold text-teal-950 shadow-sm hover:bg-teal-50"
					>
						<span>{t(lang, 'Mulai Gratis', 'Start Reading Free')}</span>
						<Icon name="arrow-right" class="h-4 w-4" />
					</a>
					<a
						href="/catalog"
						class="inline-flex items-center gap-2 rounded-2xl border border-white/25 bg-white/10 px-5 py-3 text-sm font-extrabold text-white transition hover:bg-white/20"
					>
						<Icon name="library" class="h-4 w-4" />
						<span>{t(lang, 'Jelajahi Katalog', 'Browse Catalog')}</span>
					</a>
				</div>
			</div>
		</section>

		<!-- 3 Value Props -->
		<section class="grid gap-4 md:grid-cols-3">
			<div class="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs space-y-2.5">
				<span class="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-reward-subtle text-reward">
					<Icon name="flame" class="h-5 w-5" filled />
				</span>
				<h2 class="text-sm font-extrabold text-zinc-900">
					{t(lang, 'Streak Harian & Stopwatch', 'Daily Streaks & Stopwatch')}
				</h2>
				<p class="text-xs font-medium leading-relaxed text-zinc-500">
					{t(lang, 'Ukur durasi baca langsung dengan stopwatch, catat halaman dalam hitungan detik, dan raih lencana.', 'Time your reading live, log pages in seconds, hit daily targets, and unlock badges.')}
				</p>
			</div>
			<div class="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs space-y-2.5">
				<span class="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-accent-subtle text-accent">
					<Icon name="calendar" class="h-5 w-5" />
				</span>
				<h2 class="text-sm font-extrabold text-zinc-900">
					{t(lang, 'Jadwal & Prediksi Adaptif', 'Adaptive Schedule & Forecast')}
				</h2>
				<p class="text-xs font-medium leading-relaxed text-zinc-500">
					{t(lang, 'Batasi buku bersamaan dan pantau prediksi tanggal selesai berdasarkan kecepatan bacamu.', 'Limit concurrent books and track finish-date forecasts based on your actual reading speed.')}
				</p>
			</div>
			<div class="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs space-y-2.5">
				<span class="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-ai-subtle text-ai">
					<Icon name="users" class="h-5 w-5" />
				</span>
				<h2 class="text-sm font-extrabold text-zinc-900">
					{t(lang, 'Sobat & Kartu Profil', 'Sobat & Shareable Cards')}
				</h2>
				<p class="text-xs font-medium leading-relaxed text-zinc-500">
					{t(lang, 'Ikuti teman baca, apresiasi pencapaian mereka, dan bagikan tautan profil publikmu.', 'Follow reading buddies, cheer milestones, and share your public reader profile link.')}
				</p>
			</div>
		</section>

		<!-- Live Verified Catalog Preview -->
		{#if data.featuredBooks.length > 0}
			<section class="space-y-4">
				<div class="flex items-center justify-between">
					<h2 class="text-xs font-extrabold tracking-wider text-zinc-400 uppercase">
						{t(lang, 'Katalog Buku Terverifikasi', 'Verified Book Catalog')}
					</h2>
					<a href="/catalog" class="inline-flex items-center gap-1 text-xs font-extrabold text-accent hover:underline">
						<span>{t(lang, 'Lihat semua', 'View all')}</span>
						<Icon name="arrow-right" class="h-3.5 w-3.5" />
					</a>
				</div>
				<div class="grid gap-3.5 sm:grid-cols-2">
					{#each data.featuredBooks as item (item.bookId)}
						<a
							href="/catalog"
							class="flex items-center gap-3.5 rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs transition hover:border-accent/35 hover:shadow-sm"
						>
							<BookCover title={item.title} author={item.author} genre={item.genre} size="sm" />
							<div class="min-w-0 flex-1 space-y-1">
								<div class="flex items-center justify-between gap-2">
									<span class="truncate rounded-md bg-accent-subtle px-2 py-0.5 text-[10px] font-extrabold text-accent-text uppercase">
										{item.genre}
									</span>
									<span class="shrink-0 text-[11px] font-bold text-zinc-400">{item.pageCount} {t(lang, 'hlm', 'p')}</span>
								</div>
								<h3 class="truncate text-sm font-extrabold text-zinc-900">{item.title}</h3>
								<p class="truncate text-xs font-semibold text-zinc-500">{item.author}</p>
							</div>
						</a>
					{/each}
				</div>
			</section>
		{/if}
	</div>
{:else if stats && dailyGoal}
	<!-- Logged-In Reader Dashboard Hub (Beranda with Previews for Every Page) -->
	<div class="space-y-5">
		<div class="flex items-center justify-between gap-2">
			<div>
				<h1 class="text-xl font-extrabold tracking-tight text-zinc-900">
					{firstName
						? t(lang, `Halo, ${firstName}`, `Hi, ${firstName}`)
						: t(lang, 'Beranda', 'Home')}
				</h1>
				<p class="text-xs font-medium text-zinc-500">
					{t(lang, 'Ringkasan jadwal, progres, dan aktivitas bacamu hari ini.', 'Your daily schedule, shelf, and reading overview.')}
				</p>
			</div>
			<a
				href="/shelf"
				class="inline-flex shrink-0 items-center gap-1.5 rounded-xl border-2 border-zinc-200 bg-white px-3 py-2 text-xs font-extrabold text-zinc-700 transition hover:border-accent hover:text-accent"
			>
				<Icon name="library" class="h-3.5 w-3.5" />
				<span>{t(lang, 'Rak Buku', 'Bookshelf')}</span>
			</a>
		</div>

		<!-- 1. Deep-Teal Daily Goal Hero Card -->
		<section
			aria-labelledby="daily-goal-heading"
			class="relative overflow-hidden rounded-3xl bg-gradient-to-br from-teal-800 via-teal-900 to-emerald-950 p-5 text-white shadow-md sm:p-6"
		>
			<div class="pointer-events-none absolute -top-16 -right-16 h-44 w-44 rounded-full bg-teal-400/15 blur-2xl"></div>
			{#if isGoalReached}
				<ConfettiBurst active={true} />
			{/if}

			<div class="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
				<div class="min-w-0 flex-1 space-y-1.5">
					<div class="inline-flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider text-teal-200 uppercase">
						<Icon name="target" class="h-3.5 w-3.5" />
						<h2 id="daily-goal-heading">
							{t(lang, 'Target Hari Ini', "Today's Goal")}
						</h2>
					</div>

					<div class="flex items-baseline gap-1.5">
						<span class="text-4xl font-black tracking-tight text-white">
							{stats.todayPagesRead}
						</span>
						<span class="text-sm font-bold text-teal-200/80">
							/ {dailyGoal.targetPages} {t(lang, 'halaman', 'pages')}
						</span>
					</div>

					<p class="text-xs font-medium text-teal-100/85">
						{#if isGoalReached}
							<span class="inline-flex items-center gap-1 font-extrabold text-amber-300">
								<Icon name="check-circle" class="h-3.5 w-3.5 shrink-0" />
								<span>{t(lang, 'Target tercapai! Kutu bangga padamu.', 'Goal reached! Kutu is cheering for you.')}</span>
							</span>
						{:else}
							{t(lang, `${pagesRemaining} halaman lagi untuk target hari ini.`, `${pagesRemaining} more pages to hit today's goal.`)}
						{/if}
					</p>
				</div>

				<div class="flex shrink-0 items-center justify-between gap-3 sm:justify-end">
					<div class="drop-shadow-[0_8px_16px_rgba(0,0,0,0.2)]">
						<Mascot
							mood={isGoalReached ? 'cheering' : stats.todayPagesRead > 0 ? 'excited' : 'reading'}
							size="md"
							class="h-[88px] w-[88px] sm:h-[108px] sm:w-[108px]"
							label={isGoalReached ? t(lang, 'Kutu bersorak', 'Kutu cheering') : t(lang, 'Kutu membaca', 'Kutu reading')}
						/>
					</div>
					<ProgressRing
						value={stats.todayPagesRead}
						max={dailyGoal.targetPages}
						size={80}
						strokeWidth={7}
						isCelebratory={isGoalReached}
						inverted={true}
					/>
				</div>
			</div>

			{#if currentlyReading}
				<a
					href="/books/{currentlyReading.id}"
					class="btn-tactile relative mt-5 flex min-h-[44px] w-full items-center justify-center gap-2 rounded-2xl border-teal-200 bg-white px-4 py-2.5 text-xs font-extrabold tracking-wide text-teal-950 shadow-xs hover:bg-teal-50"
				>
					<Icon name="timer" class="h-4 w-4 text-accent" />
					<span class="truncate">{t(lang, 'Mulai & Catat Sesi', 'Start & Log Session')} · {currentlyReading.title}</span>
					<Icon name="arrow-right" class="h-3.5 w-3.5 shrink-0 text-accent" />
				</a>
			{/if}
		</section>

		<!-- 2. Preview: Jadwal 7 Hari + Misi Hari Ini (Links directly to /planner) -->
		<section class="rounded-3xl border border-zinc-200/90 bg-white p-5 shadow-xs space-y-4">
			<div class="flex items-center justify-between gap-2">
				<div class="flex items-center gap-2">
					<span class="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-subtle text-accent">
						<Icon name="calendar" class="h-4 w-4" />
					</span>
					<div>
						<h2 class="text-sm font-extrabold text-zinc-900">
							{t(lang, 'Jadwal 7 Hari ke Depan', 'Next 7 Days Schedule')}
						</h2>
						<p class="text-[11px] font-medium text-zinc-400">
							{t(lang, 'Ketuk tanggal mana saja untuk buka kalender lengkap.', 'Tap any day to open the full monthly calendar.')}
						</p>
					</div>
				</div>
				<a
					href="/planner"
					class="inline-flex shrink-0 items-center gap-1 text-xs font-extrabold text-accent hover:underline"
				>
					<span>{t(lang, 'Jadwal', 'Planner')}</span>
					<Icon name="arrow-right" class="h-3.5 w-3.5" />
				</a>
			</div>

			<!-- Clickable 7-Day Mini Schedule Strip -->
			{#if upcomingWeek.length > 0}
				<a
					href="/planner"
					aria-label={t(lang, 'Buka kalender jadwal lengkap', 'Open full schedule calendar')}
					class="grid grid-cols-7 gap-1.5 rounded-2xl border border-zinc-100 bg-zinc-50/70 p-2 transition hover:border-accent/35"
				>
					{#each upcomingWeek as day (day.date)}
						{@const allDone = day.taskCount > 0 && day.completedCount === day.taskCount}
						{@const hasPlan = day.taskCount > 0}
						<div
							class="flex flex-col items-center gap-1 rounded-xl py-2 text-center transition {day.isToday
								? 'bg-accent text-white shadow-2xs'
								: hasPlan
									? 'bg-white text-zinc-800 border border-zinc-200/80'
									: 'text-zinc-400'}"
						>
							<span class="text-[10px] font-extrabold uppercase {day.isToday ? 'text-teal-100' : ''}">
								{dowShorts[day.dow]}
							</span>
							<span class="text-xs font-black tabular-nums">{day.dayNum}</span>
							{#if allDone}
								<span class="flex h-3.5 w-3.5 items-center justify-center rounded-full {day.isToday ? 'bg-white text-accent' : 'bg-emerald-500 text-white'}">
									<Icon name="check" class="h-2.5 w-2.5" strokeWidth={3} />
								</span>
							{:else if hasPlan}
								<span class="text-[9px] font-extrabold leading-none {day.isToday ? 'text-amber-300' : 'text-accent'}">
									{day.totalTargetPages}p
								</span>
							{:else}
								<span class="h-1.5 w-1.5 rounded-full {day.isToday ? 'bg-white/40' : 'bg-zinc-200'}"></span>
							{/if}
						</div>
					{/each}
				</a>
			{/if}

			<!-- Today's Scheduled Tasks -->
			{#if todayTasks.length > 0}
				<div class="space-y-2">
					{#each todayTasks as task (task.scheduleDayId)}
						{@const matchedBook = task.bookId ? bookMap.get(task.bookId) : undefined}
						<div class="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-3">
							<div class="flex min-w-0 items-center gap-3">
								{#if matchedBook}
									<BookCover title={matchedBook.title} author={matchedBook.author} genre={matchedBook.genre} size="sm" />
								{:else}
									<span class="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-subtle text-accent">
										<Icon name="book-open" class="h-4 w-4" />
									</span>
								{/if}
								<div class="min-w-0">
									<span
										class="rounded-md px-1.5 py-0.5 text-[10px] font-extrabold uppercase {task.status === 'completed'
											? 'bg-emerald-100 text-emerald-700'
											: 'bg-accent-subtle text-accent-text'}"
									>
										{task.status === 'completed' ? t(lang, 'Tuntas', 'Done') : t(lang, 'Misi Hari Ini', 'Today')}
									</span>
									<div class="mt-0.5 truncate text-xs font-extrabold text-zinc-900">
										{task.bookTitle}
									</div>
									<p class="text-[11px] font-semibold text-zinc-500">
										{t(lang, `Target ${task.targetPages} halaman`, `Target: ${task.targetPages} pages`)}
									</p>
								</div>
							</div>

							{#if task.bookId}
								<a
									href="/books/{task.bookId}"
									class="shrink-0 rounded-xl px-3 py-2 text-xs font-extrabold transition {task.status === 'completed'
										? 'border border-zinc-200 bg-white text-zinc-600 hover:border-accent hover:text-accent'
										: 'bg-accent text-white hover:bg-accent-hover'}"
								>
									{task.status === 'completed' ? t(lang, 'Buka', 'Open') : t(lang, 'Catat', 'Log')}
								</a>
							{/if}
						</div>
					{/each}
				</div>
			{:else}
				<div class="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed border-zinc-200 bg-zinc-50/60 px-3.5 py-2.5 text-xs">
					<span class="font-medium text-zinc-500">
						{t(lang, 'Hari ini istirahat terjadwal, tetap bebas baca santai.', 'Scheduled rest day today, feel free to read casually.')}
					</span>
					<a href="/planner" class="font-extrabold text-accent hover:underline">
						{t(lang, 'Atur Jadwal', 'Edit Schedule')}
					</a>
				</div>
			{/if}
		</section>

		<!-- 3. Subtle Auto-Cached Kutu AI Daily Focus Widget (Gemini Blue Palette) -->
		<section class="rounded-3xl border-2 border-ai-muted bg-gradient-to-br from-ai-subtle/85 via-white to-sky-50/50 p-4 shadow-xs">
			{#if geminiKey}
				<div class="flex items-start justify-between gap-3">
					<div class="flex min-w-0 flex-1 items-start gap-3">
						<span class="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-ai text-white shadow-2xs">
							<Icon name="gemini" class="h-4 w-4" />
						</span>
						<div class="min-w-0 flex-1 space-y-1">
							<span class="text-[10px] font-extrabold tracking-wider text-ai uppercase">
								{t(lang, 'Fokus Kutu AI', 'Kutu AI Focus')}
							</span>
							{#if loadingAi && !aiInsight}
								<p class="text-xs font-semibold text-ai-text/70">
									{t(lang, 'Menganalisis progres & jadwal hari ini...', 'Analyzing your schedule & progress...')}
								</p>
							{:else if aiError}
								<p class="text-xs font-semibold text-red-700">{aiError}</p>
							{:else if aiInsight}
								<h3 class="text-sm font-black text-ai-text">{aiInsight.headline}</h3>
								<p class="text-xs font-medium leading-relaxed text-zinc-700">{aiInsight.action}</p>
								{#if matchedFocusBook}
									<a
										href="/books/{matchedFocusBook.id}"
										class="mt-1 inline-flex items-center gap-1 text-xs font-extrabold text-ai hover:underline"
									>
										<span>{t(lang, `Buka "${matchedFocusBook.title}"`, `Open "${matchedFocusBook.title}"`)}</span>
										<Icon name="arrow-right" class="h-3.5 w-3.5" />
									</a>
								{/if}
							{/if}
						</div>
					</div>

					<div class="flex shrink-0 items-center gap-1.5">
						<a
							href="/ai"
							class="inline-flex items-center gap-1 rounded-xl bg-ai px-2.5 py-1.5 text-[11px] font-extrabold text-white transition hover:bg-ai-hover"
						>
							<span>{t(lang, 'Buka AI', 'Open AI')}</span>
							<Icon name="arrow-right" class="h-3 w-3" />
						</a>
						<button
							type="button"
							disabled={loadingAi}
							onclick={() => loadDailyAiInsight(true)}
							title={t(lang, 'Segarkan insight AI', 'Refresh AI insight')}
							aria-label={t(lang, 'Segarkan insight AI', 'Refresh AI insight')}
							class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-ai-muted bg-white text-ai transition hover:bg-ai hover:text-white disabled:opacity-45"
						>
							<Icon name="rotate-ccw" class="h-3.5 w-3.5" />
						</button>
					</div>
				</div>
			{:else}
				<div class="flex flex-wrap items-center justify-between gap-2 text-xs">
					<span class="inline-flex items-center gap-2 font-bold text-ai-text/80">
						<span class="flex h-6 w-6 items-center justify-center rounded-lg bg-ai text-white">
							<Icon name="gemini" class="h-3.5 w-3.5" />
						</span>
						<span>{t(lang, 'Aktifkan Kutu AI untuk insight fokus harian otomatis dari datamu.', 'Enable Kutu AI for automatic daily focus insights from your stats.')}</span>
					</span>
					<a href="/ai" class="inline-flex items-center gap-1 font-extrabold text-ai hover:underline">
						<span>{t(lang, 'Buka Kutu AI', 'Open Kutu AI')}</span>
						<Icon name="arrow-right" class="h-3.5 w-3.5" />
					</a>
				</div>
			{/if}
		</section>

		<!-- 4. Preview: Rak Buku (Sedang Dibaca + Quick Shelf Counts) -->
		<section aria-labelledby="active-books-heading" class="space-y-3">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<h2 id="active-books-heading" class="text-xs font-extrabold tracking-wider text-zinc-500 uppercase">
					{t(lang, 'Sedang Dibaca', 'Currently Reading')} ({readingBooks.length})
				</h2>
				<a
					href="/shelf"
					class="inline-flex items-center gap-1 text-xs font-extrabold text-accent hover:underline"
				>
					<span>{t(lang, `Semua di Rak (${books.length})`, `All on Shelf (${books.length})`)}</span>
					<Icon name="arrow-right" class="h-3.5 w-3.5" />
				</a>
			</div>

			{#if readingBooks.length === 0}
				<div class="rounded-2xl border-2 border-dashed border-zinc-200 bg-white p-6 text-center space-y-2.5">
					<div class="mx-auto flex justify-center">
						<Mascot mood="sleepy" size="md" label={t(lang, 'Belum ada buku sedang dibaca', 'No active books yet')} />
					</div>
					<p class="text-xs font-bold text-zinc-500">
						{books.length === 0
							? t(lang, 'Rak bukumu masih kosong. Yuk tambah buku pertamamu!', 'Your shelf is empty. Add your first book to get started!')
							: t(lang, 'Belum ada buku berstatus "Sedang Dibaca". Mulai salah satu dari Rak Buku.', 'No book marked as "Reading". Pick one from your Bookshelf.')}
					</p>
					<a
						href="/shelf"
						class="btn-tactile inline-flex items-center gap-1.5 rounded-xl border-teal-900 bg-accent px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-accent-hover"
					>
						<Icon name="library" class="h-3.5 w-3.5" />
						<span>{t(lang, 'Buka Rak Buku', 'Open Bookshelf')}</span>
					</a>
				</div>
			{:else}
				<div class="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
					{#each readingBooks as book (book.id)}
						<BookCard {book} variant="grid" showLogButton={true} />
					{/each}
				</div>
			{/if}
		</section>

		<!-- 5. Bottom 2-Column Page Previews: Sobat + Kamu (Challenge & Badges) -->
		<section class="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
			<!-- Preview: Sobat -->
			<a
				href="/sobat"
				class="group flex flex-col justify-between rounded-3xl border border-zinc-200/90 bg-white p-4.5 shadow-xs transition hover:border-accent/40 hover:shadow-sm space-y-3"
			>
				<div class="flex items-center justify-between gap-2">
					<div class="flex items-center gap-2">
						<span class="flex h-8 w-8 items-center justify-center rounded-xl bg-accent-subtle text-accent">
							<Icon name="users" class="h-4 w-4" />
						</span>
						<h2 class="text-sm font-extrabold text-zinc-900 group-hover:text-accent transition-colors">
							{t(lang, 'Kabar Sobat', 'Sobat Updates')}
						</h2>
					</div>
					<Icon name="arrow-right" class="h-4 w-4 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
				</div>

				{#if sobatPreview.length > 0}
					<div class="space-y-2">
						{#each sobatPreview as item (item.activityKey)}
							<div class="flex items-center gap-2.5 rounded-xl bg-zinc-50 px-2.5 py-2 text-xs">
								<span
									class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-[10px] font-black text-white"
									style="background-color: {item.avatarBg}"
								>
									{item.avatarInitials}
								</span>
								<div class="min-w-0 flex-1">
									<div class="truncate font-extrabold text-zinc-800">{item.userName}</div>
									<div class="truncate text-[11px] font-medium text-zinc-500">{item.message}</div>
								</div>
							</div>
						{/each}
					</div>
				{:else}
					<p class="rounded-xl border border-dashed border-zinc-200 bg-zinc-50/70 px-3 py-3 text-xs font-medium text-zinc-500">
						{t(lang, 'Belum ada kabar terbaru. Cari dan ikuti Sobat baca di sini.', 'No recent updates yet. Find and follow reading buddies here.')}
					</p>
				{/if}
			</a>

			<!-- Preview: Kamu (Challenge & Badges) -->
			<a
				href="/profile"
				class="group flex flex-col justify-between rounded-3xl border border-zinc-200/90 bg-white p-4.5 shadow-xs transition hover:border-accent/40 hover:shadow-sm space-y-3"
			>
				<div class="flex items-center justify-between gap-2">
					<div class="flex items-center gap-2">
						<span class="flex h-8 w-8 items-center justify-center rounded-xl bg-reward-subtle text-reward">
							<Icon name="trophy" class="h-4 w-4" />
						</span>
						<h2 class="text-sm font-extrabold text-zinc-900 group-hover:text-accent transition-colors">
							{challenge
								? t(lang, `Tantangan ${challenge.challengeYear}`, `${challenge.challengeYear} Challenge`)
								: t(lang, 'Progres Kamu', 'Your Progress')}
						</h2>
					</div>
					<Icon name="arrow-right" class="h-4 w-4 text-zinc-400 transition-transform group-hover:translate-x-0.5 group-hover:text-accent" />
				</div>

				{#if challenge}
					<div class="space-y-2.5">
						<ProgressBar
							value={challenge.completedBooks}
							max={challenge.targetBooks}
							sublabel="{challenge.completedBooks}/{challenge.targetBooks} {t(lang, 'buku', 'books')} · {challenge.completedPages.toLocaleString(locale)}/{challenge.targetPages.toLocaleString(locale)} {t(lang, 'hlm', 'p')}"
							heightClass="h-2"
						/>
						<div class="flex items-center justify-between text-[11px] font-bold text-zinc-500">
							<span class="inline-flex items-center gap-1 text-reward-text">
								<Icon name="award" class="h-3.5 w-3.5 text-reward" />
								<span>{data.unlockedBadgesCount}/{data.totalBadgesCount} {t(lang, 'lencana terbuka', 'badges unlocked')}</span>
							</span>
							<span class="font-extrabold text-accent">Level {stats.currentLevel}</span>
						</div>
					</div>
				{/if}
			</a>
		</section>
	</div>
{/if}
