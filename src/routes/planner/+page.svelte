<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import { generateScheduleAdvice, getStoredGeminiKey } from '$lib/ai/gemini';
	import type { PageProps } from './$types';
	import BookCover from '$lib/components/BookCover.svelte';
	import GenreSelect from '$lib/components/GenreSelect.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Mascot from '$lib/components/Mascot.svelte';
	import Modal from '$lib/components/Modal.svelte';
	import ReadingCalendar from '$lib/components/ReadingCalendar.svelte';

	let { data }: PageProps = $props();

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let genres = $derived<string[]>(page.data.genres ?? []);
	let activeSchedules = $derived(data.activeSchedules ?? []);
	let weeklyPlan = $derived(data.weeklyPlan);
	let scheduleDays = $derived(data.scheduleDays);
	let calendarSessions = $derived(data.calendarSessions ?? []);
	let todayIso = $derived(data.todayIso);
	let stats = $derived(data.stats);
	let activeReadingCount = $derived(
		data.books.filter((b) => b.status === 'reading').length
	);
	let maxConcurrent = $derived(stats.maxConcurrentBooks ?? 3);
	let schedulableBooks = $derived(
		data.books.filter((b) => b.status === 'reading' || b.status === 'want_to_read' || b.status === 'paused')
	);
	let plannedQueue = $derived(
		data.books.filter((b) => b.status === 'want_to_read' || b.status === 'paused')
	);
	let totalWeeklyPages = $derived(
		activeSchedules.reduce((sum, s) => sum + (s.projectedWeeklyPages || 0), 0)
	);

	let selectedDate = $state('');
	let selectedDateInitialized = $state(false);
	let bookMap = $derived(new Map(data.books.map((b) => [b.id, b])));

	$effect(() => {
		if (!selectedDateInitialized && todayIso) {
			selectedDate = todayIso;
			selectedDateInitialized = true;
		}
	});

	let selectedDayTasks = $derived(
		scheduleDays.filter((d) => d.scheduledDate === selectedDate)
	);
	let selectedDaySessions = $derived(
		calendarSessions.filter((s) => s.loggedAt === selectedDate)
	);

	let selectedDateHeading = $derived.by(() => {
		if (!selectedDate) return '';
		const d = new Date(`${selectedDate}T00:00:00Z`);
		if (Number.isNaN(d.getTime())) return selectedDate;
		return d.toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US', {
			weekday: 'long',
			day: 'numeric',
			month: 'long',
			year: 'numeric',
			timeZone: 'UTC'
		});
	});

	let showScheduleGenerator = $state(false);
	let selectedBookId = $state('');
	let customDailyPages = $state(28);
	let selectedDays = $state<number[]>([1, 2, 3, 4, 5, 6, 7]);
	let daysInitialized = $state(false);
	let isGeneratingSchedule = $state(false);
	let busyDayId = $state<string | null>(null);
	let scheduleToast = $state<string | null>(null);
	let plannerError = $state<string | null>(null);

	let showAddBook = $state(false);
	let newTitle = $state('');
	let newAuthor = $state('');
	let newPublisher = $state('');
	let newIsbn13 = $state('');
	let newGenre = $state('Self-Improvement');
	let newTotalPages = $state(250);
	let newStatus = $state<'reading' | 'want_to_read'>('want_to_read');
	let isAddingBook = $state(false);

	// Optional Client-side Kutu AI Schedule Coach (Gemini BYOK from localStorage)
	let geminiApiKey = $state('');
	let loadingAiAdvice = $state(false);
	let aiAdvice = $state<{
		summary: string;
		tips: string[];
		suggestedAdjustment?: { bookId: string; bookTitle: string; targetPagesPerDay: number } | null;
	} | null>(null);
	let aiAdviceError = $state<string | null>(null);

	onMount(() => {
		geminiApiKey = getStoredGeminiKey();
	});

	async function handleAskAiCoach() {
		if (!geminiApiKey || activeSchedules.length === 0 || loadingAiAdvice) return;
		loadingAiAdvice = true;
		aiAdviceError = null;
		try {
			const res = await generateScheduleAdvice({
				apiKey: geminiApiKey,
				books: activeSchedules.map((s) => ({
					bookId: s.bookId,
					title: s.recommendedBookTitle,
					remainingPages: s.remainingPages ?? 0,
					targetPagesPerDay: s.targetPagesPerDay,
					daysPerWeek: s.activeDaysOfWeek?.length ?? 7,
					targetFinishDate: s.targetFinishDate,
					predictedFinishDate: s.predictedFinishDate
				})),
				lang
			});
			if (!res.ok) {
				aiAdviceError = res.error ?? t(lang, 'Gagal meminta saran dari Kutu AI.', 'Failed to load AI advice.');
				return;
			}
			aiAdvice = {
				summary: res.summary,
				tips: res.tips,
				suggestedAdjustment: res.suggestedAdjustment ?? null
			};
		} finally {
			loadingAiAdvice = false;
		}
	}

	function applyAiScheduleSuggestion(adj: { bookId: string; targetPagesPerDay: number }) {
		selectedBookId = adj.bookId;
		customDailyPages = adj.targetPagesPerDay;
		const existing = activeSchedules.find((s) => s.bookId === adj.bookId);
		if (existing?.activeDaysOfWeek?.length) {
			selectedDays = [...existing.activeDaysOfWeek];
		}
		showScheduleGenerator = true;
	}

	let weekDayOptions = $derived([
		{ day: 1, label: t(lang, 'Sen', 'Mon') },
		{ day: 2, label: t(lang, 'Sel', 'Tue') },
		{ day: 3, label: t(lang, 'Rab', 'Wed') },
		{ day: 4, label: t(lang, 'Kam', 'Thu') },
		{ day: 5, label: t(lang, 'Jum', 'Fri') },
		{ day: 6, label: t(lang, 'Sab', 'Sat') },
		{ day: 7, label: t(lang, 'Min', 'Sun') }
	]);

	function formatShortDate(isoDate?: string): string {
		if (!isoDate) return '-';
		const d = new Date(`${isoDate}T00:00:00Z`);
		if (Number.isNaN(d.getTime())) return isoDate;
		return d.toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US', {
			day: 'numeric',
			month: 'short',
			year: 'numeric',
			timeZone: 'UTC'
		});
	}

	function dayShortLabel(day: number): string {
		return weekDayOptions.find((o) => o.day === day)?.label ?? String(day);
	}

	$effect(() => {
		if (!selectedBookId || !schedulableBooks.some((b) => b.id === selectedBookId)) {
			const preferred = weeklyPlan.bookId && schedulableBooks.some((b) => b.id === weeklyPlan.bookId)
				? weeklyPlan.bookId
				: schedulableBooks[0]?.id ?? '';
			selectedBookId = preferred;
		}
		if (!daysInitialized && weeklyPlan.activeDaysOfWeek?.length) {
			selectedDays = [...weeklyPlan.activeDaysOfWeek];
			customDailyPages = weeklyPlan.targetPagesPerDay || 20;
			daysInitialized = true;
		}
	});

	function togglePreferredDay(day: number) {
		if (selectedDays.includes(day)) {
			if (selectedDays.length <= 1) return;
			selectedDays = selectedDays.filter((d) => d !== day);
		} else {
			selectedDays = [...selectedDays, day].sort((a, b) => a - b);
		}
	}

	async function handleGenerateSchedule(e: SubmitEvent) {
		e.preventDefault();
		if (!selectedBookId) {
			plannerError = t(lang, 'Tambahkan buku ke rak dulu sebelum membuat jadwal.', 'Add a book to your shelf before generating a schedule.');
			return;
		}

		isGeneratingSchedule = true;
		scheduleToast = null;
		plannerError = null;

		try {
			const res = await fetch('/api/schedule', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					bookId: selectedBookId,
					targetPagesPerDay: Number(customDailyPages),
					activeDaysOfWeek: selectedDays
				})
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				plannerError = json.error ?? t(lang, 'Gagal membuat jadwal.', 'Failed to generate schedule.');
				return;
			}

			await invalidateAll();
			showScheduleGenerator = false;
			scheduleToast = t(lang, 'Jadwal baca & target harian tersimpan!', 'Weekly reading schedule & daily targets saved!');
		} catch {
			plannerError = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			isGeneratingSchedule = false;
		}
	}

	async function handleToggleDayStatus(scheduleDayId: string, currentStatus: 'pending' | 'completed' | 'missed') {
		if (busyDayId) return;
		busyDayId = scheduleDayId;
		plannerError = null;
		const nextStatus = currentStatus === 'completed' ? 'pending' : 'completed';

		try {
			const res = await fetch('/api/schedule', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ scheduleDayId, status: nextStatus })
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				plannerError = json.error ?? t(lang, 'Gagal mengubah status jadwal.', 'Could not update schedule day.');
				return;
			}
			await invalidateAll();
		} catch {
			plannerError = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			busyDayId = null;
		}
	}

	async function handleAddBook(e: SubmitEvent) {
		e.preventDefault();
		if (!newTitle.trim() || !newAuthor.trim()) return;
		isAddingBook = true;
		plannerError = null;

		try {
			const res = await fetch('/api/books', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					title: newTitle,
					author: newAuthor,
					publisher: newPublisher,
					isbn13: newIsbn13,
					genre: newGenre,
					totalPages: Number(newTotalPages),
					status: newStatus
				})
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				plannerError = json.error ?? t(lang, 'Gagal menambahkan buku.', 'Could not add book.');
				return;
			}

			await invalidateAll();
			newTitle = '';
			newAuthor = '';
			newPublisher = '';
			newIsbn13 = '';
			showAddBook = false;
			scheduleToast = t(
				lang,
				`"${json.book.title}" ditambahkan ke rak (${json.book.status === 'reading' ? 'Dibaca' : 'Rencana'})!`,
				`Added "${json.book.title}" to your shelf (${json.book.status === 'reading' ? 'Reading' : 'Planned'})!`
			);
		} catch {
			plannerError = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			isAddingBook = false;
		}
	}
</script>

<svelte:head>
	<title>{t(lang, 'Jadwal Baca | Kutubuku', 'Reading Planner | Kutubuku')}</title>
</svelte:head>

<div class="space-y-6">
	<div class="flex items-start justify-between gap-2">
		<div>
			<h1 class="text-xl font-extrabold tracking-tight text-zinc-900">
				{t(lang, 'Jadwal Baca', 'Reading Planner')}
			</h1>
			<p class="text-xs font-medium text-zinc-500">
				{t(lang, 'Susun target harian dan pantau estimasi tanggal selesai bukumu.', 'Plan daily reading targets and track your finish-date forecast.')}
			</p>
		</div>
		<span
			class="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-1.5 text-xs font-extrabold text-zinc-700 shadow-2xs"
			title={t(lang, 'Batas buku aktif bersamaan', 'Max concurrent reading books limit')}
		>
			<Icon name="library" class="h-3.5 w-3.5 text-accent" />
			<span>{activeReadingCount} / {maxConcurrent} {t(lang, 'Batas Aktif', 'Active Limit')}</span>
		</span>
	</div>

	{#if plannerError}
		<div class="flex items-center justify-between rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-700">
			<span class="inline-flex items-center gap-2">
				<Icon name="alert-triangle" class="h-4 w-4 shrink-0" />
				<span>{plannerError}</span>
			</span>
			<button
				type="button"
				onclick={() => (plannerError = null)}
				class="ml-2 hover:opacity-70"
				aria-label={t(lang, 'Tutup pesan', 'Close error')}
			>
				<Icon name="x" class="h-4 w-4" />
			</button>
		</div>
	{/if}

	{#if scheduleToast}
		<div class="flex items-center justify-between rounded-2xl border border-reward-muted bg-reward-subtle px-4 py-3 text-xs font-bold text-reward-text">
			<span class="inline-flex items-center gap-2">
				<Icon name="check-circle" class="h-4 w-4 shrink-0 text-reward" />
				<span>{scheduleToast}</span>
			</span>
			<button
				type="button"
				onclick={() => (scheduleToast = null)}
				class="ml-2 text-reward-text hover:opacity-70"
				aria-label={t(lang, 'Tutup pesan', 'Close message')}
			>
				<Icon name="x" class="h-4 w-4" />
			</button>
		</div>
	{/if}

	<!-- Interactive Monthly Reading Calendar -->
	<ReadingCalendar
		bind:selectedDate
		{todayIso}
		{scheduleDays}
		sessions={calendarSessions}
		{lang}
	/>

	<!-- Selected-Day Reading Agenda (To-Do + Logged Sessions) -->
	<section class="rounded-3xl border border-zinc-200/90 bg-white p-5 shadow-xs space-y-4">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="min-w-0">
				<div class="flex items-center gap-2">
					<span class="text-[11px] font-extrabold tracking-wider text-accent uppercase">
						{t(lang, 'Agenda Baca', 'Reading Agenda')}
					</span>
					{#if selectedDate === todayIso}
						<span class="rounded-md bg-accent px-2 py-0.5 text-[10px] font-extrabold text-white uppercase">
							{t(lang, 'Hari Ini', 'Today')}
						</span>
					{/if}
				</div>
				<h2 class="mt-0.5 text-base font-black capitalize text-zinc-900">
					{selectedDateHeading}
				</h2>
			</div>

			{#if selectedDayTasks.length > 0}
				<span class="shrink-0 rounded-xl bg-zinc-100 px-2.5 py-1 text-xs font-extrabold text-zinc-600">
					{selectedDayTasks.filter((d) => d.status === 'completed').length}/{selectedDayTasks.length} {t(lang, 'tuntas', 'done')}
				</span>
			{/if}
		</div>

		{#if selectedDayTasks.length === 0 && selectedDaySessions.length === 0}
			<div class="flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-zinc-200 bg-zinc-50/60 p-6 text-center sm:flex-row sm:text-left">
				<Mascot
					mood={selectedDate < todayIso ? 'sleepy' : 'reading'}
					size="md"
					class="h-[92px] w-[92px]"
					label={t(lang, 'Tidak ada jadwal di tanggal ini', 'No reading scheduled for this day')}
				/>
				<div class="min-w-0 flex-1 space-y-1">
					<h3 class="text-sm font-extrabold text-zinc-800">
						{selectedDate < todayIso
							? t(lang, 'Tidak ada aktivitas tercatat di hari ini', 'No reading activity on this day')
							: t(lang, 'Hari istirahat terjadwal', 'Scheduled rest day')}
					</h3>
					<p class="text-xs font-medium text-zinc-500">
						{selectedDate < todayIso
							? t(lang, 'Pilih tanggal lain dengan titik warna untuk melihat riwayat atau rencanamu.', 'Tap another date with a status dot to view past logs or upcoming plans.')
							: t(lang, 'Tidak ada target wajib di tanggal ini, tetap bebas baca santai atau atur jadwal baru di bawah.', 'No mandatory pages on this date, feel free to read casually or generate a schedule below.')}
					</p>
				</div>
			</div>
		{:else}
			<!-- Scheduled To-Do Targets -->
			{#if selectedDayTasks.length > 0}
				<div class="space-y-2.5">
					<h3 class="text-[11px] font-extrabold tracking-wider text-zinc-400 uppercase">
						{t(lang, 'Target Terjadwal', 'Scheduled Targets')}
					</h3>
					{#each selectedDayTasks as day (day.scheduleDayId)}
						{@const matchedBook = day.bookId ? bookMap.get(day.bookId) : undefined}
						<div class="flex flex-col gap-3 rounded-2xl border border-zinc-200/90 bg-zinc-50/60 p-3.5 sm:flex-row sm:items-center sm:justify-between">
							<div class="flex min-w-0 items-center gap-3">
								{#if matchedBook}
									<BookCover
										title={matchedBook.title}
										author={matchedBook.author}
										genre={matchedBook.genre}
										size="sm"
									/>
								{:else}
									<span class="flex h-12 w-10 shrink-0 items-center justify-center rounded-xl bg-accent-subtle text-accent">
										<Icon name="book-open" class="h-5 w-5" />
									</span>
								{/if}
								<div class="min-w-0 flex-1">
									<div class="flex flex-wrap items-center gap-1.5">
										<span
											class="rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase {day.status === 'completed'
												? 'bg-emerald-100 text-emerald-700'
												: day.status === 'missed'
													? 'bg-red-100 text-red-600'
													: 'bg-accent-subtle text-accent-text'}"
										>
											{day.status === 'completed'
												? t(lang, 'Selesai', 'Completed')
												: day.status === 'missed'
													? t(lang, 'Terlewat', 'Missed')
													: t(lang, 'Terjadwal', 'Scheduled')}
										</span>
									</div>
									<div class="mt-0.5 truncate text-sm font-extrabold text-zinc-900">
										{day.bookTitle}
									</div>
									<p class="text-xs font-semibold text-zinc-500">
										{t(lang, `Target baca ${day.targetPages} halaman`, `Target: read ${day.targetPages} pages`)}
									</p>
								</div>
							</div>

							<div class="flex shrink-0 items-center gap-2">
								<button
									type="button"
									disabled={busyDayId === day.scheduleDayId}
									onclick={() => handleToggleDayStatus(day.scheduleDayId, day.status)}
									class="inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold transition disabled:opacity-50 sm:flex-none {day.status === 'completed'
										? 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
										: 'border-zinc-200 bg-white text-zinc-700 hover:border-accent hover:text-accent'}"
								>
									<Icon name="check" class="h-3.5 w-3.5" strokeWidth={2.6} />
									<span>
										{day.status === 'completed'
											? t(lang, 'Selesai', 'Done')
											: t(lang, 'Tandai Selesai', 'Mark Done')}
									</span>
								</button>

								{#if day.bookId}
									<a
										href="/books/{day.bookId}"
										class="btn-tactile inline-flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-xl border-teal-900 bg-accent px-3.5 py-1.5 text-xs font-extrabold text-white hover:bg-accent-hover sm:flex-none"
									>
										<Icon name="book-open" class="h-3.5 w-3.5" />
										<span>{t(lang, 'Catat Sesi', 'Log Session')}</span>
									</a>
								{/if}
							</div>
						</div>
					{/each}
				</div>
			{/if}

			<!-- Logged Sessions on Selected Date -->
			{#if selectedDaySessions.length > 0}
				<div class="space-y-2.5">
					<h3 class="text-[11px] font-extrabold tracking-wider text-zinc-400 uppercase">
						{t(lang, 'Sesi Tercatat di Tanggal Ini', 'Sessions Logged on This Date')}
					</h3>
					{#each selectedDaySessions as sess (sess.id)}
						<a
							href="/books/{sess.bookId}"
							class="flex items-start justify-between gap-3 rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-3.5 text-xs transition hover:border-emerald-300"
						>
							<div class="min-w-0 flex-1 space-y-0.5">
								<div class="truncate font-extrabold text-zinc-900">{sess.bookTitle}</div>
								<div class="font-bold text-emerald-700">
									+{sess.pagesRead} {t(lang, 'halaman', 'pages')}
									<span class="font-semibold text-zinc-500">
										({t(lang, 'hlm.', 'p.')} {sess.startPage} → {sess.currentPage})
									</span>
									{#if sess.minutesRead}
										<span class="font-semibold text-zinc-500"> · {sess.minutesRead} {t(lang, 'mnt', 'min')}</span>
									{/if}
								</div>
								{#if sess.notes}
									<p class="truncate text-zinc-500 italic">“{sess.notes}”</p>
								{/if}
							</div>
							<span class="shrink-0 rounded-lg bg-accent-subtle px-2 py-0.5 text-[11px] font-extrabold text-accent-text">
								+{sess.xpEarned} XP
							</span>
						</a>
					{/each}
				</div>
			{/if}
		{/if}
	</section>

	<!-- Compact Multi-Book Active Schedules & Forecast Overview -->
	<section class="rounded-3xl border border-zinc-200/90 bg-white p-5 shadow-xs space-y-4">
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div class="flex items-center gap-2">
				<span class="rounded-lg bg-accent-subtle px-2.5 py-1 text-[11px] font-extrabold text-accent uppercase">
					{activeSchedules.length > 0
						? t(lang, `Jadwal Aktif (${activeSchedules.length})`, `Active Schedules (${activeSchedules.length})`)
						: t(lang, 'Belum Ada Jadwal', 'No Schedule Yet')}
				</span>
				{#if totalWeeklyPages > 0}
					<span class="text-xs font-bold text-zinc-400">
						~{totalWeeklyPages} {t(lang, 'hlm / minggu', 'pg / week')}
					</span>
				{/if}
			</div>

			<button
				type="button"
				onclick={() => (showScheduleGenerator = true)}
				class="inline-flex items-center gap-1.5 rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 py-1.5 text-xs font-extrabold text-zinc-700 transition-colors hover:border-accent/40 hover:bg-accent-subtle hover:text-accent-text"
			>
				<Icon name="sliders" class="h-3.5 w-3.5" />
				<span>{t(lang, 'Atur Jadwal', 'Edit Schedule')}</span>
			</button>
		</div>

		{#if activeSchedules.length > 0}
			<div class="space-y-2.5">
				{#each activeSchedules as plan (plan.scheduleId)}
					{@const matchedBook = plan.bookId ? bookMap.get(plan.bookId) : undefined}
					{@const dayDiff =
						plan.targetFinishDate && plan.predictedFinishDate
							? Math.round(
									(new Date(plan.predictedFinishDate).getTime() -
										new Date(plan.targetFinishDate).getTime()) /
										86400000
								)
							: null}
					{@const daysList = plan.activeDaysOfWeek ?? [1, 2, 3, 4, 5, 6, 7]}
					<a
						href={plan.bookId ? `/books/${plan.bookId}` : '/'}
						class="group block rounded-2xl border border-zinc-200/90 bg-zinc-50/60 p-3.5 transition hover:border-accent/40 hover:bg-white"
					>
						<div class="flex items-start gap-3">
							{#if matchedBook}
								<BookCover
									title={matchedBook.title}
									author={matchedBook.author}
									genre={matchedBook.genre}
									size="sm"
								/>
							{:else}
								<span class="flex h-12 w-9 shrink-0 items-center justify-center rounded-xl bg-accent-subtle text-accent">
									<Icon name="book-open" class="h-4 w-4" />
								</span>
							{/if}

							<div class="min-w-0 flex-1 space-y-1.5">
								<div class="flex items-start justify-between gap-2">
									<div class="min-w-0">
										<h3 class="truncate text-sm font-extrabold text-zinc-900 group-hover:text-accent transition-colors">
											{plan.recommendedBookTitle}
										</h3>
										<p class="text-xs font-semibold text-zinc-500">
											{plan.targetPagesPerDay} {t(lang, 'hlm/sesi', 'pg/session')} · {t(lang, 'Target selesai', 'Target')} {formatShortDate(plan.targetFinishDate)}
										</p>
									</div>
									<span class="mt-0.5 inline-flex shrink-0 items-center gap-1 text-[11px] font-extrabold text-accent">
										<span class="hidden sm:inline">{t(lang, 'Prediksi', 'Forecast')}</span>
										<Icon name="arrow-right" class="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
									</span>
								</div>

								<div class="flex flex-wrap items-center gap-1.5">
									{#each daysList as d (d)}
										<span class="rounded-md border border-zinc-200 bg-white px-1.5 py-0.5 text-[10px] font-extrabold text-zinc-600">
											{dayShortLabel(d)}
										</span>
									{/each}

									{#if dayDiff !== null}
										{#if dayDiff < 0}
											<span class="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-800">
												<Icon name="check-circle" class="h-3 w-3" />
												{t(lang, `${Math.abs(dayDiff)} hari lebih cepat`, `${Math.abs(dayDiff)}d ahead`)}
											</span>
										{:else if dayDiff === 0}
											<span class="inline-flex items-center gap-1 rounded-md bg-teal-100 px-2 py-0.5 text-[10px] font-extrabold text-teal-800">
												<Icon name="target" class="h-3 w-3" />
												{t(lang, 'Sesuai target', 'On target')}
											</span>
										{:else}
											<span class="inline-flex items-center gap-1 rounded-md bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800">
												<Icon name="alert-triangle" class="h-3 w-3" />
												{t(lang, `Telat ${dayDiff} hari`, `${dayDiff}d behind`)}
												{#if plan.requiredPagesPerReadingDay}
													· {plan.requiredPagesPerReadingDay} {t(lang, 'hlm/sesi', 'pg/day')}
												{/if}
											</span>
										{/if}
									{:else}
										<span class="inline-flex items-center gap-1 rounded-md bg-zinc-200/70 px-2 py-0.5 text-[10px] font-bold text-zinc-500">
											{t(lang, 'Catat 1 sesi untuk prediksi', 'Log 1 session for forecast')}
										</span>
									{/if}
								</div>
							</div>
						</div>
					</a>
				{/each}
			</div>

			<!-- Optional Kutu AI Schedule Coach (Distinct Gemini Blue AI Palette) -->
			<div class="rounded-2xl border-2 border-ai-muted bg-gradient-to-br from-ai-subtle/80 via-white to-sky-50/45 p-3.5 space-y-3">
				{#if geminiApiKey}
					<div class="flex flex-wrap items-center justify-between gap-2">
						<span class="inline-flex items-center gap-1.5 text-xs font-extrabold text-ai-text">
							<span class="flex h-6 w-6 items-center justify-center rounded-lg bg-ai text-white">
								<Icon name="gemini" class="h-3.5 w-3.5" />
							</span>
							<span>{t(lang, 'Saran Jadwal Kutu AI', 'Kutu AI Schedule Coach')}</span>
						</span>
						<button
							type="button"
							disabled={loadingAiAdvice}
							onclick={handleAskAiCoach}
							class="inline-flex items-center gap-1.5 rounded-xl bg-ai px-3 py-1.5 text-[11px] font-extrabold text-white transition hover:bg-ai-hover disabled:opacity-50"
						>
							<Icon name="gemini" class="h-3.5 w-3.5" />
							<span>
								{loadingAiAdvice
									? t(lang, 'Menyusun saran...', 'Thinking...')
									: aiAdvice
										? t(lang, 'Segarkan Saran AI', 'Refresh AI Tips')
										: t(lang, 'Minta Saran Jadwal AI', 'Ask AI Schedule Tips')}
							</span>
						</button>
					</div>

					{#if aiAdviceError}
						<div class="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
							<Icon name="alert-triangle" class="h-3.5 w-3.5 shrink-0" />
							<span>{aiAdviceError}</span>
						</div>
					{/if}

					{#if aiAdvice}
						<div class="rounded-xl border border-ai-muted bg-white p-3.5 space-y-2.5">
							<div class="flex items-start gap-2.5">
								<Mascot mood="excited" size="sm" class="w-12 shrink-0" label="Kutu AI" />
								<p class="text-xs font-bold leading-relaxed text-ai-text">
									{aiAdvice.summary}
								</p>
							</div>
							{#if aiAdvice.tips.length > 0}
								<ul class="space-y-1.5 pl-1 text-xs font-semibold text-zinc-700">
									{#each aiAdvice.tips as tip, i (i)}
										<li class="flex items-start gap-2">
											<Icon name="check-circle" class="mt-0.5 h-3.5 w-3.5 shrink-0 text-ai" />
											<span>{tip}</span>
										</li>
									{/each}
								</ul>
							{/if}
							{#if aiAdvice.suggestedAdjustment}
								{@const adj = aiAdvice.suggestedAdjustment}
								<div class="border-t border-ai-muted/70 pt-2.5">
									<button
										type="button"
										onclick={() => applyAiScheduleSuggestion(adj)}
										class="inline-flex items-center gap-1.5 rounded-xl border border-ai/30 bg-ai-subtle px-3 py-1.5 text-xs font-extrabold text-ai-text transition hover:bg-ai hover:text-white"
									>
										<Icon name="sliders" class="h-3.5 w-3.5" />
										<span>
											{t(
												lang,
												`Terapkan Saran: ${adj.bookTitle} (${adj.targetPagesPerDay} hlm/sesi)`,
												`Apply Suggestion: ${adj.bookTitle} (${adj.targetPagesPerDay} pg/day)`
											)}
										</span>
									</button>
								</div>
							{/if}
						</div>
					{/if}
				{:else}
					<div class="flex flex-wrap items-center justify-between gap-2 text-xs">
						<span class="inline-flex items-center gap-1.5 font-bold text-ai-text/80">
							<Icon name="gemini" class="h-3.5 w-3.5 text-ai" />
							<span>{t(lang, 'Ingin saran jadwal personal dari Kutu AI?', 'Want personal schedule coaching from Kutu AI?')}</span>
						</span>
						<a href="/settings" class="inline-flex items-center gap-1 font-extrabold text-ai hover:underline">
							<span>{t(lang, 'Pasang Gemini Key', 'Add Gemini Key')}</span>
							<Icon name="arrow-right" class="h-3.5 w-3.5" />
						</a>
					</div>
				{/if}
			</div>
		{:else}
			<div class="rounded-2xl border border-dashed border-zinc-200 bg-zinc-50/70 p-4 text-center space-y-1">
				<h2 class="text-sm font-extrabold text-zinc-900">
					{t(lang, 'Rencanakan pekan bacamu', 'Plan your reading week')}
				</h2>
				<p class="text-xs text-zinc-500">
					{t(lang, 'Klik "Atur Jadwal" untuk menyusun target harian dan kalender baca bukumu.', 'Click "Edit Schedule" to build daily page targets and fill your calendar.')}
				</p>
			</div>
		{/if}
	</section>

	<!-- Planned / Up-Next Queue (Only books waiting to be started, avoiding Beranda/Rak duplication) -->
	<section class="space-y-3">
		<div class="flex items-center justify-between gap-2">
			<h2 class="text-xs font-extrabold tracking-wider text-zinc-400 uppercase">
				{t(lang, 'Antrean Rencana', 'Up Next Queue')}
				{#if plannedQueue.length > 0}
					<span class="ml-1 text-zinc-500">({plannedQueue.length})</span>
				{/if}
			</h2>
			<button
				type="button"
				onclick={() => (showAddBook = true)}
				class="inline-flex shrink-0 items-center gap-1 rounded-xl border-2 border-zinc-200 bg-white px-3 py-1.5 text-xs font-extrabold text-accent transition-colors hover:border-accent/40 hover:bg-zinc-50"
			>
				<Icon name="plus" class="h-3.5 w-3.5" />
				<span>{t(lang, 'Tambah Buku', 'Add Book')}</span>
			</button>
		</div>

		{#if plannedQueue.length === 0}
			<p class="rounded-2xl border border-dashed border-zinc-200 bg-white px-4 py-3 text-center text-xs font-medium text-zinc-500">
				{t(lang, 'Tidak ada buku di antrean rencana. Lihat seluruh koleksimu di halaman Rak Buku.', 'No queued books waiting. View your full collection in Bookshelf.')}
			</p>
		{:else}
			<div class="space-y-2">
				{#each plannedQueue as book (book.id)}
					<a
						href="/books/{book.id}"
						class="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200/90 bg-white p-3.5 shadow-xs transition-colors hover:border-accent/35 hover:shadow-sm"
					>
						<div class="flex min-w-0 flex-1 items-center gap-3">
							<BookCover title={book.title} author={book.author} genre={book.genre} size="sm" />
							<div class="min-w-0 flex-1">
								<h3 class="truncate text-sm font-extrabold text-zinc-900">{book.title}</h3>
								<p class="truncate text-xs text-zinc-500">
									{book.author} · {book.currentPage}/{book.totalPages} {t(lang, 'halaman', 'pages')}
								</p>
							</div>
						</div>
						<span class="shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-extrabold uppercase {book.status === 'paused' ? 'bg-amber-50 text-amber-700' : 'bg-zinc-100 text-zinc-500'}">
							{book.status === 'paused' ? t(lang, 'Jeda', 'Paused') : t(lang, 'Rencana', 'Planned')}
						</span>
					</a>
				{/each}
			</div>
		{/if}
	</section>
</div>

<!-- Blur Modal: Create / Edit Book Schedule -->
<Modal
	open={showScheduleGenerator}
	title={t(lang, 'Atur / Buat Jadwal Baca', 'Customize Reading Schedule')}
	subtitle={t(lang, 'Pilih buku, target halaman harian, dan hari baca favoritmu.', 'Pick a book, daily page goal, and your preferred reading days.')}
	onClose={() => (showScheduleGenerator = false)}
>
	<form onsubmit={handleGenerateSchedule} class="space-y-4 text-xs">
		<div>
			<label for="sched-book" class="block font-bold text-zinc-700">
				{t(lang, 'Buku Fokus', 'Focus Book')}
			</label>
			{#if schedulableBooks.length === 0}
				<p class="mt-1 rounded-xl border border-dashed border-zinc-200 bg-zinc-50 px-3 py-2 text-zinc-500">
					{t(lang, 'Belum ada buku aktif di rakmu, tambahkan buku terlebih dahulu.', 'No active books on your shelf yet, add one first.')}
				</p>
			{:else}
				<select
					id="sched-book"
					bind:value={selectedBookId}
					class="mt-1 h-10 w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
				>
					{#each schedulableBooks as b (b.id)}
						<option value={b.id}>
							{b.title} ({Math.max(0, b.totalPages - b.currentPage)} {t(lang, 'hlm tersisa', 'pg left')})
						</option>
					{/each}
				</select>
			{/if}
		</div>

		<div>
			<label for="sched-pages" class="block font-bold text-zinc-700">
				{t(lang, 'Target Halaman per Sesi', 'Target Pages per Session')}
			</label>
			<input
				id="sched-pages"
				type="number"
				min="5"
				max="200"
				bind:value={customDailyPages}
				required
				class="mt-1 h-10 w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 text-sm font-extrabold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
			/>
		</div>

		<div>
			<span class="block font-bold text-zinc-700">
				{t(lang, 'Hari Baca Pilihan', 'Preferred Reading Days')}
			</span>
			<div class="mt-1.5 grid grid-cols-7 gap-1.5">
				{#each weekDayOptions as opt (opt.day)}
					{@const active = selectedDays.includes(opt.day)}
					<button
						type="button"
						onclick={() => togglePreferredDay(opt.day)}
						class="rounded-xl border-2 py-2.5 text-[11px] font-extrabold transition {active
							? 'border-accent bg-accent text-white shadow-2xs'
							: 'border-zinc-200 bg-white text-zinc-500 hover:border-zinc-300'}"
					>
						{opt.label}
					</button>
				{/each}
			</div>
		</div>

		<button
			type="submit"
			disabled={isGeneratingSchedule || schedulableBooks.length === 0}
			class="btn-tactile flex min-h-[46px] w-full items-center justify-center rounded-2xl border-teal-900 bg-accent px-4 py-2.5 text-xs font-extrabold tracking-wider text-white uppercase hover:bg-accent-hover disabled:opacity-50"
		>
			{isGeneratingSchedule
				? t(lang, 'Menyusun Jadwal...', 'Generating Schedule...')
				: t(lang, 'Simpan Jadwal Buku', 'Save Book Schedule')}
		</button>
	</form>
</Modal>

<!-- Blur Modal: Add Book to Shelf -->
<Modal
	open={showAddBook}
	title={t(lang, 'Tambah Buku ke Rak', 'Add Owned Book to Shelf')}
	subtitle={t(lang, `${activeReadingCount}/${maxConcurrent} slot sedang dibaca terpakai`, `${activeReadingCount}/${maxConcurrent} active reading slots used`)}
	onClose={() => (showAddBook = false)}
>
	<form onsubmit={handleAddBook} class="space-y-3 text-xs">
		<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
			<div>
				<label for="book-title-input" class="block font-bold text-zinc-700">{t(lang, 'Judul *', 'Title *')}</label>
				<input
					id="book-title-input"
					type="text"
					required
					placeholder={t(lang, 'mis. Filosofi Teras', 'e.g. The Psychology of Money')}
					bind:value={newTitle}
					class="mt-1 h-10 w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold focus:border-accent focus:bg-white focus:outline-none"
				/>
			</div>
			<div>
				<label for="book-author-input" class="block font-bold text-zinc-700">{t(lang, 'Penulis *', 'Author *')}</label>
				<input
					id="book-author-input"
					type="text"
					required
					placeholder={t(lang, 'mis. Henry Manampiring', 'e.g. Morgan Housel')}
					bind:value={newAuthor}
					class="mt-1 h-10 w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold focus:border-accent focus:bg-white focus:outline-none"
				/>
			</div>
			<div>
				<label for="book-publisher-input" class="block font-bold text-zinc-700">{t(lang, 'Penerbit', 'Publisher')}</label>
				<input
					id="book-publisher-input"
					type="text"
					placeholder={t(lang, 'mis. Penerbit Buku Kompas', 'e.g. Harriman House')}
					bind:value={newPublisher}
					class="mt-1 h-10 w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold focus:border-accent focus:bg-white focus:outline-none"
				/>
			</div>
			<div>
				<label for="book-isbn-input" class="block font-bold text-zinc-700">{t(lang, 'ISBN-13 (13 digit)', 'ISBN-13 (13 digits)')}</label>
				<input
					id="book-isbn-input"
					type="text"
					maxlength="13"
					placeholder="9780857197689"
					bind:value={newIsbn13}
					class="mt-1 h-10 w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold focus:border-accent focus:bg-white focus:outline-none"
				/>
			</div>
			<div>
				<label for="book-pages-input" class="block font-bold text-zinc-700">{t(lang, 'Total Halaman *', 'Total Pages *')}</label>
				<input
					id="book-pages-input"
					type="number"
					min="1"
					required
					bind:value={newTotalPages}
					class="mt-1 h-10 w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 text-xs font-bold focus:border-accent focus:bg-white focus:outline-none"
				/>
			</div>
			<div>
				<label for="book-genre-input" class="block font-bold text-zinc-700">Genre</label>
				<div class="mt-1">
					<GenreSelect id="book-genre-input" bind:value={newGenre} {genres} {lang} />
				</div>
			</div>
			<div class="sm:col-span-2">
				<label for="book-status-input" class="block font-bold text-zinc-700">{t(lang, 'Status Awal', 'Initial Shelf Status')}</label>
				<select
					id="book-status-input"
					bind:value={newStatus}
					class="mt-1 h-10 w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 text-xs font-semibold focus:border-accent focus:bg-white focus:outline-none"
				>
					<option value="want_to_read">{t(lang, 'Rencana (Antrean)', 'Planned (Up Next)')}</option>
					<option value="reading" disabled={activeReadingCount >= maxConcurrent}>
						{t(lang, 'Sedang Dibaca', 'Reading Now')} {activeReadingCount >= maxConcurrent ? t(lang, '(Batas Penuh)', '(Max Limit Reached)') : ''}
					</option>
				</select>
			</div>
		</div>

		<button
			type="submit"
			disabled={isAddingBook}
			class="btn-tactile flex min-h-[46px] w-full items-center justify-center rounded-2xl border-teal-900 bg-accent px-4 py-2.5 text-xs font-extrabold tracking-wider text-white uppercase hover:bg-accent-hover disabled:opacity-50"
		>
			{isAddingBook ? t(lang, 'Menyimpan...', 'Adding Book...') : t(lang, 'Simpan ke Rak', 'Save Book to Shelf')}
		</button>
	</form>
</Modal>
