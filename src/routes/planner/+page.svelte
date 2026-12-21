<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import type { PageProps } from './$types';
	import GenreSelect from '$lib/components/GenreSelect.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Mascot from '$lib/components/Mascot.svelte';
	import StreakWeek from '$lib/components/StreakWeek.svelte';

	let { data }: PageProps = $props();

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let genres = $derived<string[]>(page.data.genres ?? []);
	let weekDays = $derived(data.weekDays);
	let weeklyPlan = $derived(data.weeklyPlan);
	let scheduleDays = $derived(data.scheduleDays);
	let stats = $derived(data.stats);
	let activeReadingCount = $derived(
		data.books.filter((b) => b.status === 'reading').length
	);
	let maxConcurrent = $derived(stats.maxConcurrentBooks ?? 3);
	let shelfQueue = $derived(
		data.books.filter((b) => b.status !== 'completed')
	);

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

	let weekDayOptions = $derived([
		{ day: 1, label: t(lang, 'Sen', 'Mon') },
		{ day: 2, label: t(lang, 'Sel', 'Tue') },
		{ day: 3, label: t(lang, 'Rab', 'Wed') },
		{ day: 4, label: t(lang, 'Kam', 'Thu') },
		{ day: 5, label: t(lang, 'Jum', 'Fri') },
		{ day: 6, label: t(lang, 'Sab', 'Sat') },
		{ day: 7, label: t(lang, 'Min', 'Sun') }
	]);

	let dropReasonLabels = $derived<Record<string, string>>({
		too_many_books: t(lang, 'Berhenti: Terlalu Banyak Buku', 'Dropped: Too Many Books'),
		overwhelmed: t(lang, 'Berhenti: Kewalahan', 'Dropped: Overwhelmed'),
		lost_interest: t(lang, 'Berhenti: Kurang Cocok', 'Dropped: Lost Interest'),
		other: t(lang, 'Berhenti', 'Dropped')
	});

	$effect(() => {
		if (!selectedBookId || !shelfQueue.some((b) => b.id === selectedBookId)) {
			const preferred = weeklyPlan.bookId && shelfQueue.some((b) => b.id === weeklyPlan.bookId)
				? weeklyPlan.bookId
				: shelfQueue[0]?.id ?? '';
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

	function formatScheduleDayLabel(isoDate: string): { weekday: string; dateText: string } {
		const d = new Date(`${isoDate}T00:00:00Z`);
		if (Number.isNaN(d.getTime())) return { weekday: '', dateText: isoDate };
		const locale = lang === 'id' ? 'id-ID' : 'en-US';
		return {
			weekday: d.toLocaleDateString(locale, { weekday: 'short', timeZone: 'UTC' }),
			dateText: d.toLocaleDateString(locale, {
				day: 'numeric',
				month: 'short',
				year: 'numeric',
				timeZone: 'UTC'
			})
		};
	}
</script>

<svelte:head>
	<title>{t(lang, 'Jadwal Baca — Kutubuku', 'Reading Planner — Kutubuku')}</title>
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

	<!-- 7-Day Habit Strip -->
	<StreakWeek days={weekDays} />

	<!-- Reading Schedule Header Card -->
	<section class="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs space-y-3">
		<div class="flex items-center justify-between">
			<span class="rounded-lg bg-accent-subtle px-2.5 py-1 text-xs font-extrabold text-accent uppercase">
				{weeklyPlan.scheduleId
					? t(lang, 'Jadwal Aktif', 'Active Schedule')
					: t(lang, 'Belum Ada Jadwal', 'No Schedule Yet')}
			</span>
			<span class="text-xs font-bold text-zinc-400">
				~{weeklyPlan.projectedWeeklyPages} {t(lang, 'hlm / minggu', 'pages / week')}
			</span>
		</div>

		{#if weeklyPlan.scheduleId}
			{@const dayCount = weeklyPlan.activeDaysOfWeek?.length ?? 7}
			<div>
				<p class="text-[11px] font-extrabold tracking-wider text-accent uppercase">
					{weeklyPlan.recommendedBookTitle}
				</p>
				<h2 class="text-lg font-extrabold text-zinc-900">
					{weeklyPlan.targetPagesPerDay} {t(lang, 'halaman per hari', 'pages per day')}
				</h2>
				<p class="mt-1 text-xs text-zinc-600 leading-relaxed">
					{t(
						lang,
						`Membaca ${weeklyPlan.targetPagesPerDay} halaman selama ${dayCount} hari/minggu untuk "${weeklyPlan.recommendedBookTitle}".`,
						`Reading ${weeklyPlan.targetPagesPerDay} pages across ${dayCount} day${dayCount === 1 ? '' : 's'}/week for "${weeklyPlan.recommendedBookTitle}".`
					)}
				</p>
			</div>

			<!-- Reading Prediction Comparison -->

{@const dayDifference =
    weeklyPlan.targetFinishDate && weeklyPlan.predictedFinishDate
        ? Math.round(
            (
                new Date(weeklyPlan.predictedFinishDate).getTime() -
                new Date(weeklyPlan.targetFinishDate).getTime()
            ) / 86400000
        )
        : null
}

<div class="grid grid-cols-2 gap-3 pt-2">

    <!-- Target Finish Date -->
    <div class="rounded-xl bg-zinc-50 p-3">
        <p class="text-xs font-bold text-zinc-400 uppercase">
            {t(lang, 'Target Selesai', 'Target Finish')}
        </p>

        <p class="mt-1 font-extrabold text-zinc-900">
            {weeklyPlan.targetFinishDate
    ? new Date(
        weeklyPlan.targetFinishDate + 'T00:00:00Z'
      ).toLocaleDateString(
        lang === 'id' ? 'id-ID' : 'en-US',
        {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'UTC'
        }
      )
    : '—'}
        </p>
			<p class="mt-1 text-xs text-zinc-500">
				{t(lang,
					'Berdasarkan jadwal membaca yang kamu atur.',
					'Based on your planned reading schedule.')}
			</p>
    </div>

    <!-- Predicted Finish Date -->
    <div class="rounded-xl bg-teal-50 p-3">
        <p class="text-xs font-bold text-teal-600 uppercase">
            {t(lang, 'Prediksi Selesai', 'Predicted Finish')}
        </p>

        <p class="mt-1 font-extrabold text-teal-800">
            {weeklyPlan.predictedFinishDate
    ? new Date(
        weeklyPlan.predictedFinishDate + 'T00:00:00Z'
      ).toLocaleDateString(
        lang === 'id' ? 'id-ID' : 'en-US',
        {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'UTC'
        }
      )
    : '—'}
        </p>
		<p class="mt-1 text-xs text-teal-600">
    {t(lang,
        'Berdasarkan kebiasaan membaca aktualmu.',
        'Based on your actual reading habits.')}
</p>
    </div>

    <!-- Target Reading Pace -->
    <div class="rounded-xl bg-zinc-50 p-3">
        <p class="text-xs text-zinc-500">
            {t(lang, 'Target Membaca', 'Target Pace')}
        </p>

        <p class="mt-1 text-xl font-extrabold text-zinc-900">
            {weeklyPlan.targetPagesPerDay}
        </p>

        <p class="text-xs text-zinc-400">
            {t(lang, 'halaman/hari terjadwal', 'pages/scheduled day')}
        </p>
    </div>

    <!-- Actual Reading Pace -->
    <div class="rounded-xl bg-teal-50 p-3">
        <p class="text-xs text-teal-600">
            {t(lang, 'Rata-rata Aktual', 'Actual Pace')}
        </p>

        <p class="mt-1 text-xl font-extrabold text-teal-800">
            {weeklyPlan.estimatedPagesPerDay?.toFixed(1) ?? '—'}
        </p>

        <p class="text-xs text-teal-600">
            {t(lang, 'halaman/hari kalender', 'pages/calendar day')}
        </p>
    </div>

</div>

<!-- Temporary Prediction Indicator -->

{#if weeklyPlan.historyDays != null
    && weeklyPlan.historyDays > 0
    && weeklyPlan.historyDays < 7}

    <div class="rounded-xl border border-amber-200 bg-amber-50 p-4">

        <p class="inline-flex items-center gap-1.5 text-sm font-bold text-amber-800">
            <Icon name="info" class="h-4 w-4 shrink-0" />
            <span>{t(lang, 'Estimasi Sementara', 'Temporary Estimation')}</span>
        </p>

        <p class="mt-2 text-xs leading-relaxed text-amber-700">
            {t(lang,
                `Histori membacamu baru tercatat pada ${weeklyPlan.historyDays} hari aktif. Tambahkan aktivitas membaca pada hari berikutnya agar prediksi lebih representatif.`,
                `You have reading history from ${weeklyPlan.historyDays} active days. Keep logging your reading activity to improve the estimation.`)}
        </p>

        <div class="mt-3 h-2 overflow-hidden rounded-full bg-amber-200">
            <div
                class="h-full rounded-full bg-amber-500 transition-all"
                style:width={`${Math.min(
                    weeklyPlan.historyDays / 7 * 100,
                    100
                )}%`}
            ></div>
        </div>

        <p class="mt-2 text-xs text-amber-700">
            {weeklyPlan.historyDays}/7
            {t(lang, 'hari aktif membaca', 'active reading days')}
        </p>

    </div>

{/if}

<!-- Prediction Status and Recommendation -->

{#if dayDifference !== null}

    <div class="rounded-2xl border border-teal-100 bg-teal-50 p-4">
        <div class="mb-2 flex items-center gap-3">
            <Mascot
                mood={dayDifference < 0 ? 'excited' : dayDifference === 0 ? 'cheering' : 'thinking'}
                size="md"
                label={dayDifference <= 0 ? t(lang, 'Kutu senang', 'Kutu cheering') : t(lang, 'Kutu menyemangati', 'Kutu encouraging')}
            />
            <div class="min-w-0">
                {#if dayDifference < 0}
                    <p class="inline-flex items-center gap-1.5 text-sm font-extrabold text-teal-800">
                        <Icon name="check-circle" class="h-4 w-4 shrink-0 text-teal-600" />
                        <span>{t(lang,
                            `${Math.abs(dayDifference)} hari lebih awal`,
                            `${Math.abs(dayDifference)} days ahead of schedule`)}</span>
                    </p>
                {:else if dayDifference > 0}
                    <p class="inline-flex items-center gap-1.5 text-sm font-extrabold text-amber-700">
                        <Icon name="alert-triangle" class="h-4 w-4 shrink-0 text-amber-600" />
                        <span>{t(lang,
                            `Diperkirakan terlambat ${dayDifference} hari`,
                            `Estimated to be ${dayDifference} days behind schedule`)}</span>
                    </p>
                {:else}
                    <p class="inline-flex items-center gap-1.5 text-sm font-extrabold text-teal-800">
                        <Icon name="target" class="h-4 w-4 shrink-0 text-teal-600" />
                        <span>{t(lang, 'Prediksi sesuai target!', 'Your prediction is on target!')}</span>
                    </p>
                {/if}
                <p class="mt-0.5 inline-flex items-center gap-1 text-xs font-bold text-teal-700">
                    <Icon name="trending-up" class="h-3.5 w-3.5" />
                    <span>{t(lang, 'Rekomendasi Membaca', 'Reading Recommendation')}</span>
                </p>
            </div>
        </div>

        {#if dayDifference < 0}

            <p class="mt-1 text-sm leading-relaxed text-zinc-600">
                {t(lang,
                    'Kebiasaan membacamu saat ini mendukung target selesai. Pertahankan konsistensimu!',
                    'Your current reading habit supports your target. Keep up the consistency!')}
            </p>

        {:else if dayDifference > 0}

            {#if weeklyPlan.requiredPagesPerReadingDay != null}

    <div class="mt-3 grid grid-cols-2 gap-2">

        <div class="rounded-xl bg-white p-3">
            <p class="text-xs text-zinc-500">
                {t(lang, 'Sisa Halaman', 'Remaining Pages')}
            </p>
            <p class="mt-1 text-xl font-bold text-teal-700">
                {weeklyPlan.remainingPages}
            </p>
        </div>

        <div class="rounded-xl bg-white p-3">
            <p class="text-xs text-zinc-500">
                {t(lang, 'Sisa Hari Terjadwal', 'Remaining Reading Days')}
            </p>
            <p class="mt-1 text-xl font-bold text-teal-700">
                {weeklyPlan.remainingReadingDays}
            </p>
        </div>

    </div>

    <div class="mt-3 rounded-xl bg-white p-3">

        <p class="text-xs text-zinc-500">
            {t(lang,
                'Target Membaca yang Dibutuhkan',
                'Required Reading Pace')}
        </p>

        <p class="mt-1 text-xl font-bold text-teal-700">
            {weeklyPlan.requiredPagesPerReadingDay}
            {t(lang, 'hlm/hari terjadwal', 'pages/scheduled day')}
        </p>

        <p class="mt-2 text-sm leading-relaxed text-zinc-600">
            {t(lang,
                `Untuk mencapai target selesai, kamu perlu membaca minimal ${weeklyPlan.requiredPagesPerReadingDay} halaman pada setiap hari membaca yang tersisa. Jika terlalu berat, pertimbangkan memperpanjang jadwal.`,
                `To reach your target, read at least ${weeklyPlan.requiredPagesPerReadingDay} pages on each remaining scheduled reading day. Consider extending your schedule if needed.`)}
        </p>

    </div>

{:else}

    <p class="mt-2 text-sm text-zinc-600">
        {t(lang,
            'Tidak ada hari membaca yang tersisa sebelum target selesai. Silakan sesuaikan kembali jadwal membacamu.',
            'No scheduled reading days remain before your deadline. Please adjust your reading schedule.')}
    </p>

{/if}

        {:else}

            <p class="mt-1 text-sm text-zinc-600">
                {t(lang,
                    'Pertahankan kebiasaan membacamu untuk menyelesaikan buku tepat waktu.',
                    'Maintain your reading habit to finish the book on time.')}
            </p>

        {/if}

        <p class="mt-3 text-xs text-zinc-500">
            {t(lang,
                'Prediksi dapat berubah mengikuti histori membaca terbaru.',
                'Predictions may change based on your latest reading history.')}
        </p>

    </div>

{:else}

    <div class="flex items-center gap-3 rounded-2xl bg-zinc-50 p-4">
        <Mascot mood="sleepy" size="md" label={t(lang, 'Kutu menunggu catatan', 'Kutu waiting for logs')} />
        <p class="text-xs font-medium text-zinc-500 leading-relaxed">
            {t(lang,
                'Prediksi belum tersedia. Catat sesi membaca untuk mendapatkan estimasi berdasarkan kebiasaan membacamu.',
                'Prediction unavailable. Log reading sessions to receive a personalized estimation.')}
        </p>
    </div>

{/if}

		{:else}
			<div>
				<h2 class="text-base font-extrabold text-zinc-900">
					{t(lang, 'Rencanakan pekan bacamu', 'Plan your reading week')}
				</h2>
				<p class="mt-1 text-xs text-zinc-500 leading-relaxed">
					{t(lang, 'Pilih buku dari rakmu di bawah untuk membuat target halaman mingguan.', weeklyPlan.rationale)}
				</p>
			</div>
		{/if}

		<div class="pt-2">
			<button
				type="button"
				onclick={() => (showScheduleGenerator = !showScheduleGenerator)}
				class="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border-2 border-zinc-200 bg-zinc-50 px-4 py-2 text-xs font-extrabold text-zinc-700 transition-colors hover:border-accent/40 hover:bg-accent-subtle hover:text-accent-text"
			>
				<Icon name="sliders" class="h-3.5 w-3.5" />
				<span>
					{showScheduleGenerator
						? t(lang, 'Sembunyikan Pengaturan Jadwal', 'Hide Schedule Generator')
						: t(lang, 'Atur / Buat Jadwal Baca', 'Customize / Generate Schedule')}
				</span>
			</button>
		</div>

		{#if showScheduleGenerator}
			<form onsubmit={handleGenerateSchedule} class="mt-3 space-y-3 border-t border-zinc-100 pt-3 text-xs">
				<div>
					<label for="sched-book" class="block font-bold text-zinc-700">
						{t(lang, 'Buku Fokus', 'Focus Book')}
					</label>
					{#if shelfQueue.length === 0}
						<p class="mt-1 rounded-xl border border-dashed border-zinc-200 bg-zinc-50 px-3 py-2 text-zinc-500">
							{t(lang, 'Belum ada buku aktif di rakmu — tambahkan dulu di bawah.', 'No active books on your shelf yet — add one below first.')}
						</p>
					{:else}
						<select
							id="sched-book"
							bind:value={selectedBookId}
							class="mt-1 h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold text-zinc-900"
						>
							{#each shelfQueue as b (b.id)}
								<option value={b.id}>
									{b.title} ({Math.max(0, b.totalPages - b.currentPage)} {t(lang, 'hlm tersisa', 'pg left')})
								</option>
							{/each}
						</select>
					{/if}
				</div>

				<div>
					<label for="sched-pages" class="block font-bold text-zinc-700">
						{t(lang, 'Target Halaman Harian', 'Daily Target Pages')}
					</label>
					<input
						id="sched-pages"
						type="number"
						min="5"
						max="200"
						bind:value={customDailyPages}
						required
						class="mt-1 h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs font-bold text-zinc-900"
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
								class="rounded-xl border-2 py-2 text-[11px] font-extrabold transition {active
									? 'border-accent bg-accent-subtle text-accent'
									: 'border-zinc-200 bg-white text-zinc-400 hover:border-zinc-300'}"
							>
								{opt.label}
							</button>
						{/each}
					</div>
				</div>

				<button
					type="submit"
					disabled={isGeneratingSchedule || shelfQueue.length === 0}
					class="btn-tactile flex min-h-[44px] w-full items-center justify-center rounded-xl border-teal-900 bg-accent px-4 py-2 text-xs font-extrabold text-white hover:bg-accent-hover disabled:opacity-50"
				>
					{isGeneratingSchedule
						? t(lang, 'Menyusun Jadwal...', 'Generating Schedule...')
						: t(lang, 'Buat Jadwal Mingguan', 'Generate Weekly Schedule')}
				</button>
			</form>
		{/if}
	</section>

	<!-- Daily Schedule Breakdown -->
	<section class="space-y-3">
		<div class="flex items-center gap-3">
			<div class="h-px flex-1 bg-zinc-200"></div>
			<h2 class="text-xs font-extrabold tracking-wider text-zinc-400 uppercase">
				{t(lang, 'Target Jadwal Harian', 'Daily Schedule Targets')}
			</h2>
			<div class="h-px flex-1 bg-zinc-200"></div>
		</div>

		{#if scheduleDays.length === 0}
			<div class="rounded-2xl border-2 border-dashed border-zinc-200 bg-white p-6 text-center space-y-2">
				<div class="mx-auto flex justify-center">
					<Mascot mood="sleepy" size="md" label={t(lang, 'Belum ada jadwal harian', 'No daily schedule yet')} />
				</div>
				<p class="text-xs font-semibold text-zinc-400">
					{t(lang, 'Buat jadwal di atas untuk memunculkan target harianmu.', 'Generate a schedule above to create your upcoming daily reading targets.')}
				</p>
			</div>
		{:else}
			<div class="space-y-2">
				{#each scheduleDays as day (day.scheduleDayId)}
					{@const fmt = formatScheduleDayLabel(day.scheduledDate)}
					<div class="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200/90 bg-white px-4 py-3 text-xs shadow-xs">
						<div class="min-w-0 flex-1">
							<div class="truncate font-extrabold text-zinc-900">
								{fmt.weekday || day.dayName} · {day.bookTitle}
							</div>
							<p class="text-[11px] text-zinc-400">
								{fmt.dateText} · {t(lang, 'Target', 'Target')}: {day.targetPages} {t(lang, 'halaman', 'pages')}
							</p>
						</div>
						<button
							type="button"
							disabled={busyDayId === day.scheduleDayId}
							onclick={() => handleToggleDayStatus(day.scheduleDayId, day.status)}
							title={t(lang, 'Ketuk untuk ubah status selesai/menunggu', 'Click to toggle completed/pending')}
							class="inline-flex shrink-0 items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-extrabold uppercase transition disabled:opacity-50 {day.status === 'completed'
								? 'border-reward-muted bg-reward-subtle text-reward-text hover:opacity-80'
								: day.status === 'missed'
									? 'border-red-200 bg-red-50 text-red-600 hover:border-accent hover:text-accent'
									: 'border-zinc-200 bg-zinc-100 text-zinc-600 hover:border-accent hover:text-accent'}"
						>
							{#if day.status === 'completed'}
								<Icon name="check" class="h-3 w-3" strokeWidth={2.6} />
								<span>{t(lang, 'Selesai', 'Completed')}</span>
							{:else if day.status === 'missed'}
								<span>{t(lang, 'Terlewat', 'Missed')}</span>
							{:else}
								<span>{t(lang, 'Menunggu', 'Pending')}</span>
							{/if}
						</button>
					</div>
				{/each}
			</div>
		{/if}
	</section>

	<!-- Reading Queue & Shelf -->
	<section class="space-y-3">
		<div class="flex items-center justify-between gap-2">
			<h2 class="text-xs font-extrabold tracking-wider text-zinc-400 uppercase">
				{t(lang, 'Rak & Antrean Baca', 'Shelf & Concurrency Queue')}
			</h2>
			<button
				type="button"
				onclick={() => (showAddBook = !showAddBook)}
				class="inline-flex shrink-0 items-center gap-1 rounded-xl border-2 border-zinc-200 bg-white px-3 py-1.5 text-xs font-extrabold text-accent transition-colors hover:bg-zinc-50"
			>
				<Icon name={showAddBook ? 'x' : 'plus'} class="h-3.5 w-3.5" />
				<span>{showAddBook ? t(lang, 'Batal', 'Cancel') : t(lang, 'Tambah Buku', 'Add Book')}</span>
			</button>
		</div>

		{#if showAddBook}
			<form onsubmit={handleAddBook} class="rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs space-y-3 text-xs">
				<div class="flex items-center justify-between">
					<h3 class="text-sm font-extrabold text-zinc-900">
						{t(lang, 'Tambah Buku ke Rak', 'Add Owned Book to Shelf')}
					</h3>
					<span class="text-[11px] font-bold text-zinc-400">
						{activeReadingCount}/{maxConcurrent} {t(lang, 'slot aktif terpakai', 'active slots used')}
					</span>
				</div>

				<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
					<div>
						<label for="book-title-input" class="block font-bold text-zinc-700">{t(lang, 'Judul *', 'Title *')}</label>
						<input
							id="book-title-input"
							type="text"
							required
							placeholder={t(lang, 'mis. Filosofi Teras', 'e.g. The Psychology of Money')}
							bind:value={newTitle}
							class="mt-1 h-10 w-full rounded-xl border border-zinc-200 px-3 text-xs"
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
							class="mt-1 h-10 w-full rounded-xl border border-zinc-200 px-3 text-xs"
						/>
					</div>
					<div>
						<label for="book-publisher-input" class="block font-bold text-zinc-700">{t(lang, 'Penerbit', 'Publisher')}</label>
						<input
							id="book-publisher-input"
							type="text"
							placeholder={t(lang, 'mis. Penerbit Buku Kompas', 'e.g. Harriman House')}
							bind:value={newPublisher}
							class="mt-1 h-10 w-full rounded-xl border border-zinc-200 px-3 text-xs"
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
							class="mt-1 h-10 w-full rounded-xl border border-zinc-200 px-3 text-xs"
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
							class="mt-1 h-10 w-full rounded-xl border border-zinc-200 px-3 text-xs font-bold"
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
							class="mt-1 h-10 w-full rounded-xl border border-zinc-200 bg-white px-3 text-xs font-semibold"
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
					class="btn-tactile flex min-h-[44px] w-full items-center justify-center rounded-xl border-teal-900 bg-accent px-4 py-2 text-xs font-extrabold text-white hover:bg-accent-hover disabled:opacity-50"
				>
					{isAddingBook ? t(lang, 'Menyimpan...', 'Adding Book...') : t(lang, 'Simpan ke Rak', 'Save Book to Shelf')}
				</button>
			</form>
		{/if}

		{#if shelfQueue.length === 0}
			<div class="rounded-2xl border-2 border-dashed border-zinc-200 bg-white p-7 text-center space-y-2.5">
				<div class="mx-auto flex justify-center">
					<Mascot mood="sleepy" size="lg" label={t(lang, 'Antrean baca kosong', 'Empty reading queue')} />
				</div>
				<p class="text-xs font-semibold text-zinc-500">
					{t(lang, 'Belum ada buku di antrean bacamu. Tambahkan buku untuk mulai membuat jadwal.', 'No books in your queue yet. Add a book to start planning.')}
				</p>
			</div>
		{:else}
			<div class="space-y-2.5">
				{#each shelfQueue as book (book.id)}
					<a
						href="/books/{book.id}"
						class="flex items-center justify-between gap-3 rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs transition-colors hover:border-accent/35 hover:shadow-sm"
					>
						<div class="min-w-0 flex-1">
							<h3 class="truncate text-sm font-extrabold text-zinc-900">{book.title}</h3>
							<p class="truncate text-xs text-zinc-500">
								{book.author} · {book.currentPage}/{book.totalPages} {t(lang, 'halaman', 'pages')}
							</p>
						</div>
						{#if book.status === 'reading'}
							<span class="shrink-0 rounded-lg bg-accent-subtle px-2.5 py-1 text-[11px] font-extrabold text-accent uppercase">
								{t(lang, 'Dibaca', 'Reading')}
							</span>
						{:else if book.status === 'paused'}
							<span class="shrink-0 rounded-lg bg-amber-50 px-2.5 py-1 text-[11px] font-extrabold text-amber-700 uppercase">
								{t(lang, 'Jeda', 'Paused')}
							</span>
						{:else if book.status === 'dropped'}
							<span class="shrink-0 rounded-lg bg-red-50 px-2.5 py-1 text-[11px] font-extrabold text-red-600 uppercase">
								{book.dropReason ? dropReasonLabels[book.dropReason] : t(lang, 'Berhenti', 'Dropped')}
							</span>
						{:else}
							<span class="shrink-0 rounded-lg bg-zinc-100 px-2.5 py-1 text-[11px] font-extrabold text-zinc-500 uppercase">
								{t(lang, 'Rencana', 'Planned')}
							</span>
						{/if}
					</a>
				{/each}
			</div>
		{/if}
	</section>
</div>
