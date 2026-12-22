<script lang="ts">
	import { onMount } from 'svelte';
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import { getStoredGeminiKey, verifyReadingTakeaway } from '$lib/ai/gemini';
	import BookCover from '$lib/components/BookCover.svelte';
	import CelebrationModal from '$lib/components/CelebrationModal.svelte';
	import GenreSelect from '$lib/components/GenreSelect.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Mascot from '$lib/components/Mascot.svelte';
	import ProgressBar from '$lib/components/ProgressBar.svelte';
	import ReadingTimer from '$lib/components/ReadingTimer.svelte';
	import type { BookStatus, DropReason } from '$lib/types';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let genres = $derived<string[]>(page.data.genres ?? []);
	let book = $derived(data.book);
	let sessions = $derived(data.sessions);
	let prediction = $derived(data.prediction);
	let bookPlan = $derived(data.bookPlan);

	let hasPredictionData = $derived(
		Boolean(
			prediction &&
				(prediction.avgPagesPerDay !== null ||
					prediction.pagesPerHour !== null ||
					prediction.remainingPages === 0)
		)
	);

	let scheduleDayDiff = $derived.by(() => {
		if (!bookPlan?.targetFinishDate || !bookPlan?.predictedFinishDate) return null;
		return Math.round(
			(new Date(bookPlan.predictedFinishDate).getTime() -
				new Date(bookPlan.targetFinishDate).getTime()) /
				86400000
		);
	});

	function formatLongDate(iso?: string | null): string {
		if (!iso) return '—';
		const d = new Date(`${iso}T00:00:00Z`);
		if (Number.isNaN(d.getTime())) return iso;
		return d.toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US', {
			day: 'numeric',
			month: 'long',
			year: 'numeric',
			timeZone: 'UTC'
		});
	}

	let pagesRead = $state(15);
	let durationHours = $state<number | ''>(0);
	let durationMinutes = $state<number | ''>(20);
	let notes = $state('');
	let isSubmitting = $state(false);
	let sessionError = $state<string | null>(null);

	let geminiApiKey = $state('');
	let isCheckingAiNote = $state(false);
	let aiNoteResult = $state<{ coherent: boolean; feedback: string } | null>(null);

	onMount(() => {
		geminiApiKey = getStoredGeminiKey();
	});

	let remainingPages = $derived(Math.max(0, book.totalPages - book.currentPage));
	let maxSessionPages = $derived(Math.min(remainingPages, 600));
	let trimmedNote = $derived(notes.trim());
	let noteWordCount = $derived(
		trimmedNote ? trimmedNote.split(/\s+/).filter((w) => /[A-Za-z0-9\u00C0-\u024F]/.test(w)).length : 0
	);
	let noteHasSpamRepeat = $derived(/(.)\1{5,}/.test(trimmedNote));
	let isNoteValid = $derived(
		trimmedNote.length >= 15 && noteWordCount >= 3 && !noteHasSpamRepeat
	);

	let statusLabels = $derived<Record<BookStatus, string>>({
		reading: t(lang, 'Sedang Dibaca', 'Reading'),
		want_to_read: t(lang, 'Rencana Baca', 'Planned'),
		paused: t(lang, 'Dijeda', 'Paused'),
		completed: t(lang, 'Selesai', 'Finished'),
		dropped: t(lang, 'Berhenti', 'Dropped')
	});

	let selectedStatus = $state<BookStatus>('reading');
	let selectedDropReason = $state<DropReason>('too_many_books');
	let isUpdatingStatus = $state(false);
	let statusFeedback = $state<{ ok: boolean; text: string } | null>(null);

	let showEditForm = $state(false);
	let editTitle = $state('');
	let editAuthor = $state('');
	let editTotalPages = $state(1);
	let editCurrentPage = $state(0);
	let editGenre = $state('');
	let isSavingEdit = $state(false);
	let editError = $state<string | null>(null);
	let confirmDelete = $state(false);
	let isDeleting = $state(false);

	$effect(() => {
		selectedStatus = book.status;
		if (book.dropReason) {
			selectedDropReason = book.dropReason;
		}
		if (remainingPages > 0 && pagesRead > remainingPages) {
			pagesRead = remainingPages;
		}
		if (!showEditForm) {
			editTitle = book.title;
			editAuthor = book.author;
			editTotalPages = book.totalPages;
			editCurrentPage = book.currentPage;
			editGenre = book.genre ?? '';
		}
	});

	let showAllSessions = $state(false);
	let displayedSessions = $derived(showAllSessions ? sessions : sessions.slice(0, 3));

	let celebration = $state<{
		xp: number;
		pages: number;
		streak: number;
		streakExtended: boolean;
		totalXp: number;
		currentLevel: number;
		previousLevel: number;
		isGoalMet: boolean;
		bookFinished: boolean;
		newlyUnlockedBadges: { id: string; title: string; description: string }[];
	} | null>(null);

	let progressPercent = $derived(
		book.totalPages <= 0 ? 0 : Math.round((book.currentPage / book.totalPages) * 100)
	);

	let computedTotalMinutes = $derived.by(() => {
		const h = Math.max(0, Math.floor(Number(durationHours) || 0));
		const m = Math.max(0, Math.floor(Number(durationMinutes) || 0));
		return h * 60 + m;
	});

	let speedWarning = $derived.by(() => {
		if (pagesRead >= 50 && computedTotalMinutes === 0) {
			return t(
				lang,
				'Untuk sesi 50+ halaman, isi durasi membacamu ya.',
				'For 50+ page sessions, please include your reading duration.'
			);
		}
		if (computedTotalMinutes > 0 && pagesRead > 10 && pagesRead / computedTotalMinutes > 5) {
			const ppm = (pagesRead / computedTotalMinutes).toFixed(1);
			return t(
				lang,
				`Kecepatan baca terlalu tinggi (${ppm} hlm/menit). Cek lagi jumlah halaman atau durasimu.`,
				`Reading speed looks unrealistic (${ppm} pages/min). Double-check pages or duration.`
			);
		}
		return null;
	});

	let canSaveSession = $derived(
		!isSubmitting && pagesRead >= 1 && pagesRead <= maxSessionPages && isNoteValid && !speedWarning
	);

	async function handleVerifyNoteWithAi() {
		if (!geminiApiKey || !isNoteValid || isCheckingAiNote) return;
		isCheckingAiNote = true;
		aiNoteResult = null;
		const endPage = Math.min(book.totalPages, book.currentPage + Math.max(1, pagesRead));
		try {
			const res = await verifyReadingTakeaway({
				apiKey: geminiApiKey,
				bookTitle: book.title,
				bookAuthor: book.author,
				startPage: book.currentPage + 1,
				endPage,
				pagesRead: Math.max(1, pagesRead),
				note: trimmedNote,
				lang
			});
			aiNoteResult = { coherent: res.coherent, feedback: res.feedback };
		} finally {
			isCheckingAiNote = false;
		}
	}

	function formatMinutes(total: number): string {
		const hrs = Math.floor(total / 60);
		const mins = total % 60;
		if (hrs > 0 && mins > 0) return lang === 'id' ? `${hrs}j ${mins}m` : `${hrs}h ${mins}m`;
		if (hrs > 0) return lang === 'id' ? `${hrs} jam` : `${hrs} hr`;
		return lang === 'id' ? `${mins} mnt` : `${mins} min`;
	}

	function setDurationPreset(totalMins: number) {
		durationHours = Math.floor(totalMins / 60);
		durationMinutes = totalMins % 60;
	}

	function handleApplyTimerDuration(hours: number, minutes: number) {
		durationHours = hours;
		durationMinutes = minutes;
	}

	function incrementPages(delta: number) {
		const maxAllowed = Math.max(1, remainingPages);
		pagesRead = Math.min(maxAllowed, Math.max(1, pagesRead + delta));
	}

	async function handleSaveEdit(e: SubmitEvent) {
		e.preventDefault();
		isSavingEdit = true;
		editError = null;
		try {
			const res = await fetch('/api/books', {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					bookId: book.id,
					title: editTitle.trim(),
					author: editAuthor.trim(),
					totalPages: Number(editTotalPages),
					currentPage: Number(editCurrentPage),
					genre: editGenre.trim() || 'General'
				})
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				editError = json.error ?? t(lang, 'Gagal memperbarui buku.', 'Failed to update book.');
				return;
			}
			showEditForm = false;
			await invalidateAll();
		} catch {
			editError = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			isSavingEdit = false;
		}
	}

	async function handleDeleteBook() {
		isDeleting = true;
		editError = null;
		try {
			const res = await fetch('/api/books', {
				method: 'DELETE',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ bookId: book.id })
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				statusFeedback = {
					ok: false,
					text: json.error ?? t(lang, 'Gagal menghapus buku.', 'Could not remove book.')
				};
				confirmDelete = false;
				return;
			}
			await goto('/', { invalidateAll: true });
		} catch {
			statusFeedback = {
				ok: false,
				text: t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.')
			};
			confirmDelete = false;
		} finally {
			isDeleting = false;
		}
	}

	async function handleUpdateStatus(e: SubmitEvent) {
		e.preventDefault();
		isUpdatingStatus = true;
		statusFeedback = null;

		try {
			const res = await fetch('/api/books', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					bookId: book.id,
					status: selectedStatus,
					dropReason: selectedStatus === 'dropped' ? selectedDropReason : null
				})
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				statusFeedback = { ok: false, text: json.error ?? t(lang, 'Gagal memperbarui status.', 'Update failed.') };
			} else {
				await invalidateAll();
				statusFeedback = {
					ok: true,
					text: t(
						lang,
						`Status rak diperbarui ke "${statusLabels[selectedStatus]}".`,
						`Updated shelf status to "${statusLabels[selectedStatus]}".`
					)
				};
			}
		} catch {
			statusFeedback = {
				ok: false,
				text: t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.')
			};
		} finally {
			isUpdatingStatus = false;
		}
	}

	async function handleSaveSession(e: SubmitEvent) {
		e.preventDefault();
		if (pagesRead < 1 || remainingPages <= 0) return;
		if (speedWarning) {
			sessionError = speedWarning;
			return;
		}
		if (!isNoteValid) {
			sessionError = noteHasSpamRepeat
				? t(
						lang,
						'Catatan bacaan terlihat berulang tidak wajar. Tulis poin nyata dari bacaanmu.',
						'Your note looks repetitive. Write a real takeaway from what you read.'
					)
				: t(
						lang,
						'Tulis ringkasan atau kutipan singkat minimal 15 karakter (min. 3 kata) agar sesi valid.',
						'Write a brief takeaway of at least 15 characters (3+ words) to validate your session.'
					);
			return;
		}

		isSubmitting = true;
		sessionError = null;

		try {
			const totalMins = computedTotalMinutes;
			const res = await fetch('/api/sessions', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					bookId: book.id,
					pagesRead: Number(pagesRead),
					minutesRead: totalMins > 0 ? totalMins : undefined,
					notes: trimmedNote
				})
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				sessionError = json.error ?? t(lang, 'Gagal mencatat sesi baca.', 'Failed to log reading session.');
				return;
			}

			const result = json.result;
			await invalidateAll();

			celebration = {
				xp: result.xpEarned,
				pages: result.session.pagesRead,
				streak: result.newStreak,
				streakExtended: Boolean(result.streakExtended),
				totalXp: result.totalXp,
				currentLevel: result.currentLevel,
				previousLevel: result.previousLevel ?? result.currentLevel,
				isGoalMet: Boolean(result.isGoalNewlyMet),
				bookFinished: result.bookUpdated?.status === 'completed',
				newlyUnlockedBadges: result.newlyUnlockedBadges ?? []
			};

			notes = '';
			aiNoteResult = null;
		} catch {
			sessionError = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			isSubmitting = false;
		}
	}
</script>

<svelte:head>
	<title>{book.title} — Kutubuku</title>
</svelte:head>

<div class="space-y-6 pb-12">
	<!-- Top Navigation / Back & Edit -->
	<div class="flex items-center justify-between">
		<a
			href="/"
			class="flex min-h-[40px] items-center gap-1.5 rounded-xl px-1 text-xs font-extrabold text-zinc-600 transition-colors hover:text-zinc-900"
			aria-label={t(lang, 'Kembali ke Jurnal', 'Back to dashboard')}
		>
			<Icon name="arrow-left" class="h-4 w-4" />
			<span>{t(lang, 'Kembali', 'Dashboard')}</span>
		</a>

		<button
			type="button"
			onclick={() => {
				showEditForm = !showEditForm;
				confirmDelete = false;
			}}
			class="inline-flex items-center gap-1.5 rounded-xl border-2 border-zinc-200 bg-white px-3 py-1.5 text-xs font-extrabold text-zinc-700 transition hover:border-zinc-300 hover:bg-zinc-50"
		>
			<Icon name={showEditForm ? 'x' : 'pencil'} class="h-3.5 w-3.5" />
			<span>{showEditForm ? t(lang, 'Batal Edit', 'Cancel Edit') : 'Edit'}</span>
		</button>
	</div>

	{#if showEditForm}
		<form
			onsubmit={handleSaveEdit}
			class="rounded-2xl border-2 border-accent/30 bg-white p-5 shadow-sm space-y-3.5"
		>
			<h2 class="text-sm font-extrabold text-zinc-900">
				{t(lang, 'Edit Detail Buku', 'Edit Book Details')}
			</h2>

			{#if editError}
				<div class="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
					<Icon name="alert-triangle" class="h-4 w-4 shrink-0" />
					<span>{editError}</span>
				</div>
			{/if}

			<div class="space-y-3">
				<label class="block space-y-1">
					<span class="text-xs font-extrabold text-zinc-600">{t(lang, 'Judul', 'Title')}</span>
					<input
						type="text"
						required
						bind:value={editTitle}
						class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 py-2 text-sm font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
					/>
				</label>

				<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
					<label class="block space-y-1">
						<span class="text-xs font-extrabold text-zinc-600">{t(lang, 'Penulis', 'Author')}</span>
						<input
							type="text"
							bind:value={editAuthor}
							class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
						/>
					</label>
					<div class="space-y-1">
						<label for="edit-book-genre" class="block text-xs font-extrabold text-zinc-600">Genre</label>
						<GenreSelect id="edit-book-genre" bind:value={editGenre} {genres} {lang} />
					</div>
				</div>

				<div class="grid grid-cols-2 gap-2.5">
					<label class="block space-y-1">
						<span class="text-xs font-extrabold text-zinc-600">{t(lang, 'Halaman Saat Ini', 'Current Page')}</span>
						<input
							type="number"
							min="0"
							max={editTotalPages}
							bind:value={editCurrentPage}
							class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
						/>
					</label>
					<label class="block space-y-1">
						<span class="text-xs font-extrabold text-zinc-600">{t(lang, 'Total Halaman', 'Total Pages')}</span>
						<input
							type="number"
							min="1"
							required
							bind:value={editTotalPages}
							class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
						/>
					</label>
				</div>
			</div>

			<div class="flex items-center justify-between gap-2 border-t border-zinc-100 pt-3">
				{#if !confirmDelete}
					<button
						type="button"
						onclick={() => (confirmDelete = true)}
						class="inline-flex items-center gap-1.5 rounded-xl border-2 border-red-200 bg-red-50 px-3.5 py-2 text-xs font-extrabold text-red-600 hover:bg-red-100"
					>
						<Icon name="trash" class="h-3.5 w-3.5" />
						<span>{t(lang, 'Hapus dari Rak', 'Remove from Shelf')}</span>
					</button>
				{:else}
					<div class="flex items-center gap-1.5">
						<button
							type="button"
							disabled={isDeleting}
							onclick={handleDeleteBook}
							class="rounded-xl bg-red-600 px-3 py-2 text-xs font-extrabold text-white hover:bg-red-700 disabled:opacity-50"
						>
							{isDeleting ? t(lang, 'Menghapus...', 'Removing...') : t(lang, 'Yakin Hapus', 'Confirm Remove')}
						</button>
						<button
							type="button"
							onclick={() => (confirmDelete = false)}
							class="rounded-xl border border-zinc-200 px-2.5 py-2 text-xs font-bold text-zinc-500"
						>
							{t(lang, 'Batal', 'Cancel')}
						</button>
					</div>
				{/if}

				<button
					type="submit"
					disabled={isSavingEdit}
					class="rounded-xl bg-accent px-4 py-2 text-xs font-extrabold text-white hover:bg-accent-hover disabled:opacity-50"
				>
					{isSavingEdit ? t(lang, 'Menyimpan...', 'Saving...') : t(lang, 'Simpan Perubahan', 'Save Changes')}
				</button>
			</div>
		</form>
	{/if}

	<!-- Book Header Card -->
	<header
		class="overflow-hidden rounded-3xl border border-zinc-200/90 bg-white p-5 shadow-xs"
		aria-labelledby="book-title"
	>
		<div class="flex items-start gap-4">
			<BookCover title={book.title} author={book.author} genre={book.genre} size="md" />

			<div class="flex min-w-0 flex-1 flex-col justify-between self-stretch">
				<div>
					<div class="flex flex-wrap items-center gap-1.5">
						<span class="rounded-md bg-accent-subtle px-2 py-0.5 text-[10px] font-extrabold text-accent-text uppercase">
							{book.genre || t(lang, 'Umum', 'General')}
						</span>
						{#if book.userBookId}
							<span class="text-[11px] font-bold text-zinc-400">{book.userBookId}</span>
						{/if}
					</div>
					<h1 id="book-title" class="mt-1 text-lg font-black tracking-tight text-zinc-900 truncate">
						{book.title}
					</h1>
					<p class="text-xs font-medium text-zinc-500 truncate">
						{book.author}
						{#if book.publisher}
							· {book.publisher}
						{/if}
					</p>
				</div>

				<div class="mt-4">
					<ProgressBar
						value={book.currentPage}
						max={book.totalPages}
						sublabel={t(
							lang,
							`Halaman ${book.currentPage} dari ${book.totalPages}`,
							`Page ${book.currentPage} of ${book.totalPages}`
						)}
						showPercentage={true}
						heightClass="h-2.5"
					/>
				</div>
			</div>
		</div>

		<!-- Shelf Status & Drop Reason Control -->
		<form onsubmit={handleUpdateStatus} class="mt-4 border-t border-zinc-100 pt-3.5 text-xs space-y-2.5">
			<div class="flex flex-wrap items-center gap-2">
				<label for="shelf-status" class="font-bold text-zinc-600">
					{t(lang, 'Status Rak:', 'Shelf Status:')}
				</label>
				<select
					id="shelf-status"
					bind:value={selectedStatus}
					class="h-9 rounded-xl border border-zinc-200 bg-zinc-50 px-3 text-xs font-bold text-zinc-800"
				>
					<option value="reading">{t(lang, 'Sedang Dibaca', 'Reading')}</option>
					<option value="want_to_read">{t(lang, 'Rencana Baca', 'Planned (Want to Read)')}</option>
					<option value="paused">{t(lang, 'Dijeda', 'Paused')}</option>
					<option value="completed">{t(lang, 'Selesai', 'Finished')}</option>
					<option value="dropped">{t(lang, 'Berhenti', 'Dropped')}</option>
				</select>

				{#if selectedStatus === 'dropped'}
					<select
						aria-label={t(lang, 'Alasan berhenti', 'Reason for dropping book')}
						bind:value={selectedDropReason}
						class="h-9 rounded-xl border border-red-200 bg-red-50 px-3 text-xs font-bold text-red-700"
					>
						<option value="too_many_books">{t(lang, 'Alasan: Terlalu Banyak Buku', 'Reason: Too Many Books')}</option>
						<option value="overwhelmed">{t(lang, 'Alasan: Kewalahan', 'Reason: Overwhelmed')}</option>
						<option value="lost_interest">{t(lang, 'Alasan: Kurang Cocok', 'Reason: Lost Interest')}</option>
						<option value="other">{t(lang, 'Alasan: Lainnya', 'Reason: Other')}</option>
					</select>
				{/if}

				<button
					type="submit"
					disabled={isUpdatingStatus}
					class="h-9 rounded-xl border border-zinc-200 bg-white px-3.5 font-extrabold text-zinc-700 transition-colors hover:border-accent hover:text-accent"
				>
					{isUpdatingStatus ? t(lang, 'Menyimpan...', 'Saving...') : t(lang, 'Perbarui Status', 'Update Status')}
				</button>
			</div>

			{#if statusFeedback}
				<p class="flex items-center gap-1.5 text-[11px] font-bold {statusFeedback.ok ? 'text-accent' : 'text-red-600'}">
					<Icon name={statusFeedback.ok ? 'check-circle' : 'alert-triangle'} class="h-3.5 w-3.5 shrink-0" />
					<span>{statusFeedback.text}</span>
				</p>
			{/if}
		</form>
	</header>

	<!-- Celebratory Session Popup Modal -->
	{#if celebration}
		<CelebrationModal
			open={true}
			{lang}
			xpEarned={celebration.xp}
			pagesRead={celebration.pages}
			newStreak={celebration.streak}
			streakExtended={celebration.streakExtended}
			totalXp={celebration.totalXp}
			currentLevel={celebration.currentLevel}
			previousLevel={celebration.previousLevel}
			isGoalNewlyMet={celebration.isGoalMet}
			bookFinished={celebration.bookFinished}
			bookTitle={book.title}
			newlyUnlockedBadges={celebration.newlyUnlockedBadges}
			onClose={() => (celebration = null)}
		/>
	{/if}

	<!-- Live Reading Stopwatch + Target Duration -->
	<ReadingTimer bookId={book.id} {lang} onApplyDuration={handleApplyTimerDuration} />

	<!-- Log Session Form (with 2-Box Jam / Menit Duration) -->
	<section
		aria-labelledby="log-form-title"
		class="rounded-3xl border border-zinc-200/90 bg-white p-6 shadow-xs"
	>
		<div class="mb-5 flex items-center gap-2.5">
			<span class="flex h-9 w-9 items-center justify-center rounded-xl bg-accent-subtle text-accent">
				<Icon name="book-open" class="h-4 w-4" />
			</span>
			<div>
				<h2 id="log-form-title" class="text-base font-extrabold tracking-tight text-zinc-900">
					{t(lang, 'Catat Sesi Baca', 'Log Reading Session')}
				</h2>
				<p class="text-xs text-zinc-500">
					{t(lang, 'Catat halaman dan durasi hari ini untuk dapat XP dan menjaga streak.', 'Track pages and duration today to gain XP and maintain your streak.')}
				</p>
			</div>
		</div>

		{#if remainingPages <= 0}
			<div class="flex flex-col items-center gap-3 rounded-2xl border border-teal-200 bg-teal-50/70 p-6 text-center">
				<Mascot
					mood="cheering"
					size="md"
					label={t(lang, 'Kutu merayakan buku tuntas', 'Kutu celebrating finished book')}
				/>
				<div class="space-y-1">
					<h3 class="text-sm font-black text-teal-950">
						{t(lang, 'Buku ini sudah tuntas dibaca!', 'You finished this book!')}
					</h3>
					<p class="text-xs font-medium text-teal-800/80">
						{t(
							lang,
							'Semua halaman sudah tercatat. Jika ingin membaca ulang atau menyesuaikan halaman, gunakan tombol Edit di atas.',
							'Every page has been logged. Use Edit above if you want to adjust your page progress.'
						)}
					</p>
				</div>
			</div>
		{:else}
		<form onsubmit={handleSaveSession} class="space-y-5">
			{#if sessionError}
				<div class="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
					<Icon name="alert-triangle" class="h-4 w-4 shrink-0" />
					<span>{sessionError}</span>
				</div>
			{/if}

			<div>
				<label for="pages-read" class="block text-xs font-extrabold text-zinc-700">
					{t(lang, 'Halaman Dibaca', 'Pages Read')}
				</label>

				<div class="mt-2 flex items-center gap-2">
					<button
						type="button"
						onclick={() => incrementPages(-1)}
						disabled={pagesRead <= 1}
						class="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border-2 border-zinc-200 bg-zinc-50 text-base font-bold text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-40"
						aria-label={t(lang, 'Kurangi 1 halaman', 'Decrease pages read by 1')}
					>
						−
					</button>

					<div class="relative flex-1">
						<input
							id="pages-read"
							type="number"
							min="1"
							max={maxSessionPages}
							bind:value={pagesRead}
							required
							class="h-11 w-full rounded-xl border-2 border-zinc-200 bg-white px-3 text-center text-lg font-extrabold text-zinc-900 focus:border-accent focus:outline-hidden"
						/>
					</div>

					<button
						type="button"
						disabled={pagesRead >= remainingPages}
						onclick={() => incrementPages(1)}
						class="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl border-2 border-zinc-200 bg-zinc-50 text-base font-bold text-zinc-700 transition-colors hover:bg-zinc-100 disabled:opacity-40"
						aria-label={t(lang, 'Tambah 1 halaman', 'Increase pages read by 1')}
					>
						+
					</button>
				</div>

				<div class="mt-2.5 flex items-center gap-2">
					<span class="text-xs font-semibold text-zinc-400">{t(lang, 'Tambah cepat:', 'Quick add:')}</span>
					{#each [5, 10, 20] as preset}
						<button
							type="button"
							onclick={() => incrementPages(preset)}
							class="flex min-h-[34px] items-center rounded-lg border border-zinc-200 bg-zinc-50 px-3 text-xs font-bold text-zinc-700 transition-colors hover:border-accent/40 hover:bg-accent-subtle hover:text-accent-text"
						>
							+{preset}
						</button>
					{/each}
				</div>
			</div>

			<!-- Split Duration: Jam & Menit -->
			<div class="space-y-2">
				<div class="flex items-center justify-between">
					<span class="text-xs font-extrabold text-zinc-700">
						{t(lang, 'Durasi Membaca', 'Reading Duration')}
						<span class="font-normal text-zinc-400">({t(lang, 'opsional', 'optional')})</span>
					</span>
					{#if computedTotalMinutes > 0}
						<span class="inline-flex items-center gap-1 rounded-md bg-accent-subtle px-2 py-0.5 text-[11px] font-extrabold text-accent-text">
							<Icon name="clock" class="h-3 w-3" />
							{formatMinutes(computedTotalMinutes)}
						</span>
					{/if}
				</div>

				<div class="grid grid-cols-2 gap-3">
					<label class="relative block">
						<span class="mb-1 block text-[11px] font-bold text-zinc-500">
							{t(lang, 'Jam', 'Hours')}
						</span>
						<div class="relative flex items-center">
							<input
								id="duration-hours"
								type="number"
								min="0"
								max="24"
								placeholder="0"
								bind:value={durationHours}
								class="h-11 w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 pr-12 pl-3.5 text-sm font-extrabold text-zinc-900 focus:border-accent focus:bg-white focus:outline-hidden"
							/>
							<span class="pointer-events-none absolute right-3.5 text-xs font-bold text-zinc-400">
								{t(lang, 'jam', 'hr')}
							</span>
						</div>
					</label>

					<label class="relative block">
						<span class="mb-1 block text-[11px] font-bold text-zinc-500">
							{t(lang, 'Menit', 'Minutes')}
						</span>
						<div class="relative flex items-center">
							<input
								id="duration-minutes"
								type="number"
								min="0"
								max="59"
								placeholder="20"
								bind:value={durationMinutes}
								class="h-11 w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 pr-14 pl-3.5 text-sm font-extrabold text-zinc-900 focus:border-accent focus:bg-white focus:outline-hidden"
							/>
							<span class="pointer-events-none absolute right-3.5 text-xs font-bold text-zinc-400">
								{t(lang, 'mnt', 'min')}
							</span>
						</div>
					</label>
				</div>

				<div class="flex flex-wrap items-center gap-1.5 pt-0.5">
					<span class="text-xs font-semibold text-zinc-400">{t(lang, 'Preset:', 'Presets:')}</span>
					{#each [
						{ mins: 15, label: '15m' },
						{ mins: 30, label: '30m' },
						{ mins: 45, label: '45m' },
						{ mins: 60, label: lang === 'id' ? '1 jam' : '1 hr' },
						{ mins: 90, label: lang === 'id' ? '1j 30m' : '1h 30m' }
					] as p (p.mins)}
						<button
							type="button"
							onclick={() => setDurationPreset(p.mins)}
							class="rounded-lg border px-2.5 py-1 text-[11px] font-bold transition {computedTotalMinutes === p.mins
								? 'border-accent bg-accent-subtle text-accent-text'
								: 'border-zinc-200 bg-zinc-50 text-zinc-600 hover:bg-zinc-100'}"
						>
							{p.label}
						</button>
					{/each}
				</div>

				{#if speedWarning}
					<div class="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-800">
						<Icon name="alert-triangle" class="h-3.5 w-3.5 shrink-0 text-amber-600" />
						<span>{speedWarning}</span>
					</div>
				{/if}
			</div>

			<div class="space-y-2">
				<div class="flex flex-wrap items-center justify-between gap-1.5">
					<label for="session-notes" class="block text-xs font-extrabold text-zinc-700">
						{t(lang, 'Ringkasan / Kutipan Bacaan', 'Reading Takeaway / Quote')}
						<span class="text-red-500">*</span>
					</label>
					<span
						class="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-extrabold {isNoteValid
							? 'bg-emerald-100 text-emerald-700'
							: 'bg-zinc-100 text-zinc-500'}"
					>
						{#if isNoteValid}
							<Icon name="check" class="h-3 w-3" strokeWidth={2.8} />
							<span>{t(lang, 'Tervalidasi', 'Validated')}</span>
						{:else}
							<span>{trimmedNote.length}/15 {t(lang, 'karakter · min. 3 kata', 'chars · 3+ words')}</span>
						{/if}
					</span>
				</div>

				<textarea
					id="session-notes"
					rows="3"
					required
					minlength="15"
					maxlength="2000"
					placeholder={t(
						lang,
						`Tulis 1 poin menarik atau kutipan dari hlm. ${book.currentPage + 1}–${Math.min(book.totalPages, book.currentPage + Math.max(1, pagesRead))} untuk memvalidasi sesimu...`,
						`Share 1 takeaway or quote from pages ${book.currentPage + 1}–${Math.min(book.totalPages, book.currentPage + Math.max(1, pagesRead))} to verify your session...`
					)}
					bind:value={notes}
					oninput={() => {
						aiNoteResult = null;
					}}
					class="w-full resize-none rounded-xl border-2 bg-zinc-50 p-3 text-xs font-medium text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:outline-hidden {noteHasSpamRepeat
						? 'border-amber-300 focus:border-amber-500'
						: 'border-zinc-200 focus:border-accent'}"
				></textarea>

				{#if noteHasSpamRepeat}
					<p class="text-[11px] font-bold text-amber-700">
						{t(lang, 'Hindari huruf berulang. Tulis ringkasan nyata dari bacaanmu.', 'Avoid repeated characters. Write a real takeaway from what you read.')}
					</p>
				{/if}

				{#if geminiApiKey}
					<div class="flex flex-wrap items-center justify-between gap-2 pt-0.5">
						<span class="text-[11px] font-semibold text-zinc-400">
							{t(lang, 'Kutu AI aktif (opsional)', 'Kutu AI connected (optional)')}
						</span>
						<button
							type="button"
							disabled={!isNoteValid || isCheckingAiNote}
							onclick={handleVerifyNoteWithAi}
							class="inline-flex items-center gap-1.5 rounded-lg border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] font-extrabold text-teal-800 transition hover:bg-teal-100 disabled:opacity-45"
						>
							<Icon name="star" class="h-3 w-3" />
							<span>
								{isCheckingAiNote
									? t(lang, 'Kutu AI memeriksa...', 'Kutu AI reviewing...')
									: t(lang, 'Minta Tanggapan Kutu AI', 'Ask Kutu AI Feedback')}
							</span>
						</button>
					</div>

					{#if aiNoteResult}
						<div
							class="flex items-start gap-2.5 rounded-2xl border p-3 text-xs {aiNoteResult.coherent
								? 'border-teal-200 bg-teal-50/70 text-teal-900'
								: 'border-amber-200 bg-amber-50/80 text-amber-900'}"
						>
							<Mascot
								mood={aiNoteResult.coherent ? 'excited' : 'thinking'}
								size="sm"
								class="w-12 shrink-0"
								label="Kutu AI"
							/>
							<div class="min-w-0 flex-1 space-y-0.5">
								<p class="text-[10px] font-extrabold tracking-wider uppercase opacity-75">
									{aiNoteResult.coherent
										? t(lang, 'Tanggapan Kutu AI', 'Kutu AI Reflection')
										: t(lang, 'Saran Kutu AI', 'Kutu AI Nudge')}
								</p>
								<p class="font-semibold leading-relaxed">{aiNoteResult.feedback}</p>
							</div>
						</div>
					{/if}
				{/if}
			</div>

			<button
				type="submit"
				disabled={!canSaveSession}
				class="btn-tactile flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border-teal-900 bg-accent px-5 py-3 text-sm font-extrabold text-white shadow-xs hover:bg-accent-hover disabled:opacity-45"
			>
				{#if isSubmitting}
					<span class="text-xs">{t(lang, 'Menyimpan sesi...', 'Saving session...')}</span>
				{:else}
					<Icon name="check" class="h-4 w-4" strokeWidth={2.5} />
					<span>{t(lang, 'Simpan Sesi', 'Save Session')}</span>
				{/if}
			</button>
		</form>
		{/if}
	</section>

	<!-- Unified Per-Book Forecast, Target Comparison & Kutu Recommendation -->
	<section class="rounded-3xl border border-teal-200/80 bg-white p-6 shadow-xs space-y-4">
		<div class="flex items-start justify-between gap-2">
			<div class="flex items-center gap-2.5">
				<span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
					<Icon name="trending-up" class="h-4 w-4" />
				</span>
				<div>
					<h2 class="text-base font-extrabold text-zinc-900">
						{t(lang, 'Prediksi & Target Baca', 'Reading Forecast & Target')}
					</h2>
					<p class="text-xs text-zinc-500">
						{t(
							lang,
							'Perbandingan jadwal target dengan kecepatan baca aktualmu.',
							'Compares your planned target with your actual reading pace.'
						)}
					</p>
				</div>
			</div>

			<a
				href="/planner"
				class="inline-flex shrink-0 items-center gap-1 rounded-xl border border-zinc-200 bg-zinc-50 px-2.5 py-1.5 text-[11px] font-extrabold text-zinc-600 transition hover:border-accent hover:text-accent"
			>
				<Icon name="sliders" class="h-3 w-3" />
				<span>{bookPlan ? t(lang, 'Ubah Jadwal', 'Edit Schedule') : t(lang, 'Atur Jadwal', 'Set Schedule')}</span>
			</a>
		</div>

		{#if remainingPages === 0}
			<div class="rounded-2xl border border-emerald-200 bg-emerald-50/80 p-4">
				<p class="inline-flex items-center gap-1.5 text-sm font-black text-emerald-900">
					<Icon name="check-circle" class="h-4 w-4 text-emerald-600" />
					<span>{t(lang, 'Buku sudah selesai dibaca!', 'Book completed!')}</span>
				</p>
				{#if prediction?.pagesPerHour}
					<p class="mt-1 text-xs font-semibold text-emerald-700">
						{t(
							lang,
							`Rata-rata kecepatan bacamu: ${prediction.pagesPerHour.toFixed(1)} halaman/jam.`,
							`Your average reading speed: ${prediction.pagesPerHour.toFixed(1)} pages/hour.`
						)}
					</p>
				{/if}
			</div>
		{:else if !hasPredictionData}
			<!-- Compact Zero-Log State (No Empty Dash Boxes) -->
			{#if bookPlan}
				<div class="rounded-2xl border border-zinc-200/80 bg-zinc-50/80 p-4 space-y-2">
					<div class="flex flex-wrap items-center justify-between gap-2">
						<span class="text-[11px] font-extrabold tracking-wider text-zinc-400 uppercase">
							{t(lang, 'Target Jadwal Aktif', 'Active Schedule Target')}
						</span>
						<span class="rounded-md bg-accent-subtle px-2 py-0.5 text-[11px] font-extrabold text-accent-text">
							{bookPlan.targetPagesPerDay} {t(lang, 'hlm/sesi', 'pg/session')} · {bookPlan.activeDaysOfWeek?.length ?? 7} {t(lang, 'hari/mgg', 'd/wk')}
						</span>
					</div>
					<div class="flex flex-wrap items-baseline justify-between gap-2">
						<p class="text-base font-black text-zinc-900">
							{formatLongDate(bookPlan.targetFinishDate)}
						</p>
						<span class="text-xs font-semibold text-zinc-500">
							{remainingPages} {t(lang, 'hlm tersisa', 'pg left')}
						</span>
					</div>
					<p class="border-t border-zinc-200/70 pt-2 text-xs font-medium text-zinc-500">
						{t(
							lang,
							'Catat sesi baca pertamamu di atas untuk mengaktifkan prediksi selesai, kecepatan baca, dan rekomendasi Kutu.',
							'Log your first reading session above to unlock finish-date prediction, reading speed, and Kutu recommendations.'
						)}
					</p>
				</div>
			{:else}
				<div class="rounded-2xl border border-dashed border-zinc-200 bg-zinc-50/70 p-4 text-xs font-medium text-zinc-500 leading-relaxed">
					{t(
						lang,
						'Catat sesi baca pertamamu di atas (atau atur jadwal di halaman Jadwal) untuk melihat prediksi tanggal selesai dan rekomendasi baca.',
						'Log your first reading session above (or set a schedule in Planner) to see your finish-date forecast and recommendations.'
					)}
				</div>
			{/if}
		{:else}
			<!-- Active Forecast & Schedule Comparison -->
			{#if bookPlan}
				<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<div class="rounded-2xl border border-zinc-200/80 bg-zinc-50 p-3.5">
						<p class="text-[11px] font-extrabold text-zinc-400 uppercase">
							{t(lang, 'Target Selesai', 'Target Finish')}
						</p>
						<p class="mt-1 text-base font-black text-zinc-900">
							{formatLongDate(bookPlan.targetFinishDate)}
						</p>
						<p class="mt-0.5 text-[11px] font-semibold text-zinc-500">
							{bookPlan.targetPagesPerDay} {t(lang, 'hlm/sesi', 'pg/session')} · {bookPlan.activeDaysOfWeek?.length ?? 7} {t(lang, 'hari/minggu', 'days/week')}
						</p>
					</div>

					<div class="rounded-2xl border border-teal-200/80 bg-teal-50/80 p-3.5">
						<p class="text-[11px] font-extrabold text-teal-600 uppercase">
							{t(lang, 'Prediksi Selesai', 'Predicted Finish')}
						</p>
						<p class="mt-1 text-base font-black text-teal-900">
							{formatLongDate(bookPlan.predictedFinishDate)}
						</p>
						<p class="mt-0.5 text-[11px] font-semibold text-teal-700">
							{prediction?.estimatedDays != null
								? t(lang, `~${prediction.estimatedDays} hari lagi berdasarkan pace aktual`, `~${prediction.estimatedDays} days left at current pace`)
								: t(lang, 'Berdasarkan histori 14 hari terakhir', 'Based on recent 14-day history')}
						</p>
					</div>
				</div>

				<!-- Temporary Estimation Progress (< 7 active reading days) -->
				{#if bookPlan.historyDays != null && bookPlan.historyDays > 0 && bookPlan.historyDays < 7}
					<div class="rounded-2xl border border-amber-200 bg-amber-50/90 p-3.5 space-y-2">
						<div class="flex items-center justify-between gap-2">
							<p class="inline-flex items-center gap-1.5 text-xs font-extrabold text-amber-800">
								<Icon name="info" class="h-3.5 w-3.5 shrink-0" />
								<span>{t(lang, 'Estimasi Sementara', 'Temporary Estimation')}</span>
							</p>
							<span class="text-[11px] font-extrabold text-amber-700 tabular-nums">
								{bookPlan.historyDays}/7 {t(lang, 'hari aktif', 'active days')}
							</span>
						</div>
						<div class="h-1.5 overflow-hidden rounded-full bg-amber-200">
							<div
								class="h-full rounded-full bg-amber-500 transition-all"
								style:width={`${Math.min((bookPlan.historyDays / 7) * 100, 100)}%`}
							></div>
						</div>
						<p class="text-[11px] font-medium leading-relaxed text-amber-800/85">
							{t(
								lang,
								'Catat lebih banyak hari membaca agar akurasi prediksi makin tepat.',
								'Log more reading days to make this forecast more representative.'
							)}
						</p>
					</div>
				{/if}

				<!-- Kutu Reading Recommendation -->
				{#if scheduleDayDiff !== null}
					<div class="rounded-2xl border border-teal-100 bg-teal-50/70 p-4 space-y-3">
						<div class="flex items-center gap-3">
							<Mascot
								mood={scheduleDayDiff < 0 ? 'excited' : scheduleDayDiff === 0 ? 'cheering' : 'thinking'}
								size="sm"
								label={scheduleDayDiff <= 0 ? t(lang, 'Kutu senang', 'Kutu cheering') : t(lang, 'Kutu menyemangati', 'Kutu encouraging')}
							/>
							<div class="min-w-0">
								{#if scheduleDayDiff < 0}
									<p class="inline-flex items-center gap-1.5 text-sm font-extrabold text-teal-800">
										<Icon name="check-circle" class="h-4 w-4 shrink-0 text-teal-600" />
										<span>{t(lang, `${Math.abs(scheduleDayDiff)} hari lebih awal`, `${Math.abs(scheduleDayDiff)} days ahead of target`)}</span>
									</p>
								{:else if scheduleDayDiff > 0}
									<p class="inline-flex items-center gap-1.5 text-sm font-extrabold text-amber-700">
										<Icon name="alert-triangle" class="h-4 w-4 shrink-0 text-amber-600" />
										<span>{t(lang, `Diperkirakan terlambat ${scheduleDayDiff} hari`, `Estimated ${scheduleDayDiff} days behind target`)}</span>
									</p>
								{:else}
									<p class="inline-flex items-center gap-1.5 text-sm font-extrabold text-teal-800">
										<Icon name="target" class="h-4 w-4 shrink-0 text-teal-600" />
										<span>{t(lang, 'Prediksi sesuai target!', 'Right on target!')}</span>
									</p>
								{/if}
								<p class="mt-0.5 text-xs font-semibold text-zinc-600 leading-relaxed">
									{#if scheduleDayDiff < 0}
										{t(lang, 'Ritme bacamu saat ini melampaui jadwal. Pertahankan konsistensinya!', 'Your current reading pace is ahead of schedule. Keep it up!')}
									{:else if scheduleDayDiff === 0}
										{t(lang, 'Pertahankan ritme bacamu agar tuntas tepat waktu.', 'Keep your steady pace to finish right on time.')}
									{:else if bookPlan.requiredPagesPerReadingDay != null}
										{t(
											lang,
											`Butuh minimal ${bookPlan.requiredPagesPerReadingDay} halaman di setiap sisa ${bookPlan.remainingReadingDays} hari terjadwal — atau perpanjang jadwal di halaman Jadwal.`,
											`Read at least ${bookPlan.requiredPagesPerReadingDay} pages on each of the ${bookPlan.remainingReadingDays} remaining scheduled days — or extend your schedule in Planner.`
										)}
									{:else}
										{t(
											lang,
											'Tidak ada hari terjadwal tersisa sebelum target selesai. Pertimbangkan perpanjang jadwalmu.',
											'No scheduled reading days remain before your deadline. Consider adjusting your schedule.'
										)}
									{/if}
								</p>
							</div>
						</div>
					</div>
				{/if}
			{:else if prediction?.predictedFinishDate}
				<div class="rounded-2xl border border-teal-100 bg-teal-50/80 p-4">
					<p class="inline-flex items-center gap-1.5 text-xs font-extrabold text-teal-800">
						<Icon name="calendar" class="h-3.5 w-3.5" />
						<span>{t(lang, 'Prediksi Tanggal Selesai', 'Predicted Finish Date')}</span>
					</p>
					<p class="mt-1 text-xl font-black text-teal-900">
						{formatLongDate(prediction.predictedFinishDate)}
					</p>
					<p class="mt-0.5 text-xs font-medium text-teal-700">
						{t(
							lang,
							`Diperkirakan selesai dalam ${prediction.estimatedDays} hari.`,
							`Estimated to finish in ${prediction.estimatedDays} days.`
						)}
					</p>
				</div>
			{/if}

			<!-- 4-Metric Reading Pace Breakdown -->
			{#if prediction}
				<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
					<div class="rounded-2xl border border-zinc-100 bg-zinc-50/80 p-3">
						<p class="text-[10px] font-bold text-zinc-500 uppercase">{t(lang, 'Sisa', 'Remaining')}</p>
						<p class="mt-1 text-lg font-black text-teal-700">{prediction.remainingPages}</p>
						<p class="text-[10px] font-medium text-zinc-400">{t(lang, 'halaman', 'pages')}</p>
					</div>

					<div class="rounded-2xl border border-zinc-100 bg-zinc-50/80 p-3">
						<p class="text-[10px] font-bold text-zinc-500 uppercase">{t(lang, 'Rata-rata', 'Daily Pace')}</p>
						<p class="mt-1 text-lg font-black text-teal-700">{prediction.avgPagesPerDay?.toFixed(1) ?? '—'}</p>
						<p class="text-[10px] font-medium text-zinc-400">{t(lang, 'hlm/hari', 'pg/day')}</p>
					</div>

					<div class="rounded-2xl border border-zinc-100 bg-zinc-50/80 p-3">
						<p class="text-[10px] font-bold text-zinc-500 uppercase">{t(lang, 'Kecepatan', 'Speed')}</p>
						<p class="mt-1 text-lg font-black text-teal-700">{prediction.pagesPerHour?.toFixed(1) ?? '—'}</p>
						<p class="text-[10px] font-medium text-zinc-400">{t(lang, 'hlm/jam', 'pg/hr')}</p>
					</div>

					<div class="rounded-2xl border border-zinc-100 bg-zinc-50/80 p-3">
						<p class="text-[10px] font-bold text-zinc-500 uppercase">{t(lang, 'Sisa Waktu', 'Time Left')}</p>
						<p class="mt-1 text-lg font-black text-teal-700">
							{prediction.remainingMinutes !== null ? formatMinutes(prediction.remainingMinutes) : '—'}
						</p>
						<p class="text-[10px] font-medium text-zinc-400">{t(lang, 'waktu baca', 'read time')}</p>
					</div>
				</div>
			{/if}
		{/if}
	</section>

	<!-- Recent Sessions for this Book -->
	<section aria-labelledby="history-heading" class="space-y-3">
		<div class="flex items-center justify-between px-1">
			<h2 id="history-heading" class="text-xs font-extrabold tracking-wider text-zinc-500 uppercase">
				{t(lang, 'Sesi Terbaru', 'Recent Sessions')} ({sessions.length})
			</h2>

			{#if sessions.length > 3}
				<button
					type="button"
					onclick={() => (showAllSessions = !showAllSessions)}
					class="text-xs font-bold text-accent hover:underline"
				>
					{showAllSessions
						? t(lang, 'Tampilkan 3 terbaru', 'Show 3 recent')
						: t(lang, `Lihat semua (${sessions.length})`, `View all (${sessions.length})`)}
				</button>
			{/if}
		</div>

		{#if sessions.length === 0}
			<div class="rounded-2xl border-2 border-dashed border-zinc-200 bg-white p-6 text-center text-xs font-medium text-zinc-500">
				{t(lang, 'Belum ada sesi baca untuk buku ini.', 'No reading sessions recorded for this book yet.')}
			</div>
		{:else}
			<ul class="space-y-2.5" role="list">
				{#each displayedSessions as session (session.id)}
					<li class="rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs">
						<div class="flex items-center justify-between gap-2">
							<div class="flex flex-wrap items-center gap-2">
								<span class="text-sm font-extrabold text-zinc-900">
									+{session.pagesRead} {t(lang, 'halaman', 'pages')}
								</span>
								{#if session.startPage !== undefined && session.currentPage !== undefined}
									<span class="text-xs font-semibold text-zinc-400">
										({t(lang, 'hlm.', 'p.')} {session.startPage} → {session.currentPage})
									</span>
								{/if}
								{#if session.minutesRead}
									<span class="inline-flex items-center gap-1 rounded-md bg-zinc-100 px-1.5 py-0.5 text-[11px] font-bold text-zinc-500">
										<Icon name="clock" class="h-3 w-3" />
										{formatMinutes(session.minutesRead)}
									</span>
								{/if}
							</div>

							<div class="flex shrink-0 items-center gap-2">
								<span class="rounded-md border border-reward-muted bg-reward-subtle px-2 py-0.5 text-[10px] font-extrabold text-reward">
									+{session.xpEarned} XP
								</span>
								<time datetime={session.loggedAt} class="text-xs font-medium text-zinc-400">
									{session.loggedAt}
								</time>
							</div>
						</div>

						{#if session.notes}
							<p class="mt-2 border-t border-zinc-100 pt-2 text-xs leading-relaxed text-zinc-600">
								“{session.notes}”
							</p>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</div>
