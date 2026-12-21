<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import BookCover from '$lib/components/BookCover.svelte';
	import ConfettiBurst from '$lib/components/ConfettiBurst.svelte';
	import GenreSelect from '$lib/components/GenreSelect.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Mascot from '$lib/components/Mascot.svelte';
	import ProgressBar from '$lib/components/ProgressBar.svelte';
	import ReadingTimer from '$lib/components/ReadingTimer.svelte';
	import type { BookStatus, DropReason } from '$lib/types';
	import type { PageProps } from './$types';
	import { fade, fly } from 'svelte/transition';

	let { data }: PageProps = $props();

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let genres = $derived<string[]>(page.data.genres ?? []);
	let book = $derived(data.book);
	let sessions = $derived(data.sessions);

	let pagesRead = $state(15);
	let durationHours = $state<number | ''>(0);
	let durationMinutes = $state<number | ''>(20);
	let notes = $state('');
	let isSubmitting = $state(false);
	let sessionError = $state<string | null>(null);

	let remainingPages = $derived(Math.max(0, book.totalPages - book.currentPage));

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

	let xpMessage = $state<{
		xp: number;
		streak: number;
		pages: number;
		isGoalMet: boolean;
	} | null>(null);

	let messageTimer: ReturnType<typeof setTimeout> | null = null;

	let progressPercent = $derived(
		book.totalPages <= 0 ? 0 : Math.round((book.currentPage / book.totalPages) * 100)
	);

	let computedTotalMinutes = $derived.by(() => {
		const h = Math.max(0, Math.floor(Number(durationHours) || 0));
		const m = Math.max(0, Math.floor(Number(durationMinutes) || 0));
		return h * 60 + m;
	});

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
					notes: notes.trim() || undefined
				})
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				sessionError = json.error ?? t(lang, 'Gagal mencatat sesi baca.', 'Failed to log reading session.');
				return;
			}

			const result = json.result;
			await invalidateAll();

			xpMessage = {
				xp: result.xpEarned,
				streak: result.newStreak,
				pages: result.session.pagesRead,
				isGoalMet: result.isGoalNewlyMet
			};

			notes = '';

			if (messageTimer) clearTimeout(messageTimer);
			messageTimer = setTimeout(() => {
				xpMessage = null;
			}, 4500);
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

	<!-- Reward XP Notification Toast with Kutu & Confetti -->
	{#if xpMessage}
		<div
			in:fly={{ y: -10, duration: 280 }}
			out:fade={{ duration: 150 }}
			role="status"
			aria-live="polite"
			class="relative flex items-center justify-between rounded-2xl border-2 border-reward-muted bg-reward-subtle px-4 py-3 text-reward shadow-sm"
		>
			<div class="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
				<ConfettiBurst active={true} />
			</div>
			<div class="relative flex items-center gap-3">
				<Mascot
					mood="cheering"
					size="sm"
					class="h-[74px] w-[74px]"
					label={t(lang, 'Kutu merayakan XP', 'Kutu celebrating XP')}
				/>
				<div>
					<p class="text-sm font-black text-reward-text">
						+{xpMessage.xp} XP {t(lang, 'Didapat!', 'Earned!')}
					</p>
					<p class="text-xs font-semibold text-zinc-600">
						{t(lang, `Tercatat ${xpMessage.pages} halaman · Streak ${xpMessage.streak} hari`, `Logged ${xpMessage.pages} pages · Streak at ${xpMessage.streak} days`)}
						{#if xpMessage.isGoalMet}
							<span class="font-extrabold text-reward-text">· {t(lang, 'Target harian tercapai!', 'Daily goal completed!')}</span>
						{/if}
					</p>
				</div>
			</div>

			<button
				type="button"
				onclick={() => (xpMessage = null)}
				class="relative flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg text-reward-text hover:opacity-70"
				aria-label={t(lang, 'Tutup notifikasi', 'Dismiss notification')}
			>
				<Icon name="x" class="h-4 w-4" />
			</button>
		</div>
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
							max={remainingPages}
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
			</div>

			<div>
				<label for="session-notes" class="block text-xs font-extrabold text-zinc-700">
					{t(lang, 'Catatan & Kutipan', 'Notes & Takeaways')}
					<span class="font-normal text-zinc-400">({t(lang, 'opsional', 'optional')})</span>
				</label>
				<textarea
					id="session-notes"
					rows="2"
					placeholder={t(lang, 'Poin penting atau kutipan yang berkesan?', 'What stood out or what quote resonated?')}
					bind:value={notes}
					class="mt-1.5 w-full resize-none rounded-xl border-2 border-zinc-200 bg-zinc-50 p-3 text-xs font-medium text-zinc-900 placeholder:text-zinc-400 focus:border-accent focus:bg-white focus:outline-hidden"
				></textarea>
			</div>

			<button
				type="submit"
				disabled={isSubmitting}
				class="btn-tactile flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border-teal-900 bg-accent px-5 py-3 text-sm font-extrabold text-white shadow-xs hover:bg-accent-hover disabled:opacity-50"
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

	<!-- Reading Prediction -->
	<section class="rounded-3xl border border-teal-200/80 bg-white p-6 shadow-xs">
		<div class="flex items-center gap-2.5">
			<span class="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
				<Icon name="trending-up" class="h-4 w-4" />
			</span>
			<div>
				<h2 class="text-base font-extrabold text-zinc-900">
					{t(lang, 'Prediksi Membaca', 'Reading Prediction')}
				</h2>
				<p class="text-xs text-zinc-500">
					{t(
						lang,
						'Estimasi berdasarkan histori membaca selama maksimal 14 hari terakhir.',
						'Estimation based on up to 14 days of reading history.'
					)}
				</p>
			</div>
		</div>

		{#if data.prediction}
			{@const prediction = data.prediction}

			<div class="mt-4 grid grid-cols-2 gap-3">
				<div class="rounded-2xl border border-zinc-100 bg-zinc-50/80 p-3.5">
					<p class="text-[11px] font-bold text-zinc-500">{t(lang, 'Sisa Halaman', 'Remaining Pages')}</p>
					<p class="mt-1 text-xl font-black text-teal-700">{prediction.remainingPages}</p>
					<p class="text-[11px] font-medium text-zinc-400">{t(lang, 'halaman', 'pages')}</p>
				</div>

				<div class="rounded-2xl border border-zinc-100 bg-zinc-50/80 p-3.5">
					<p class="text-[11px] font-bold text-zinc-500">{t(lang, 'Rata-rata Membaca', 'Reading Pace')}</p>
					<p class="mt-1 text-xl font-black text-teal-700">{prediction.avgPagesPerDay?.toFixed(1) ?? '—'}</p>
					<p class="text-[11px] font-medium text-zinc-400">{t(lang, 'halaman/hari', 'pages/day')}</p>
				</div>

				<div class="rounded-2xl border border-zinc-100 bg-zinc-50/80 p-3.5">
					<p class="text-[11px] font-bold text-zinc-500">{t(lang, 'Kecepatan Membaca', 'Reading Speed')}</p>
					<p class="mt-1 text-xl font-black text-teal-700">{prediction.pagesPerHour?.toFixed(1) ?? '—'}</p>
					<p class="text-[11px] font-medium text-zinc-400">{t(lang, 'halaman/jam', 'pages/hour')}</p>
				</div>

				<div class="rounded-2xl border border-zinc-100 bg-zinc-50/80 p-3.5">
					<p class="text-[11px] font-bold text-zinc-500">{t(lang, 'Sisa Waktu Membaca', 'Remaining Time')}</p>
					<p class="mt-1 text-xl font-black text-teal-700">
						{#if prediction.remainingMinutes !== null}
							{formatMinutes(prediction.remainingMinutes)}
						{:else}
							—
						{/if}
					</p>
					<p class="text-[11px] font-medium text-zinc-400">{t(lang, 'waktu efektif', 'effective reading time')}</p>
				</div>
			</div>

			<div class="mt-4 rounded-2xl border border-teal-100 bg-teal-50/80 p-4">
				<p class="inline-flex items-center gap-1.5 text-xs font-extrabold text-teal-800">
					<Icon name="calendar" class="h-3.5 w-3.5" />
					<span>{t(lang, 'Prediksi Tanggal Selesai', 'Predicted Finish Date')}</span>
				</p>

				{#if prediction.remainingPages === 0}
					<p class="mt-1 text-lg font-black text-teal-900">
						{t(lang, 'Buku sudah selesai!', 'Book completed!')}
					</p>
				{:else if prediction.predictedFinishDate}
					<p class="mt-1 text-xl font-black text-teal-900">
						{new Date(prediction.predictedFinishDate + 'T00:00:00Z').toLocaleDateString(
							lang === 'id' ? 'id-ID' : 'en-US',
							{
								day: 'numeric',
								month: 'long',
								year: 'numeric',
								timeZone: 'UTC'
							}
						)}
					</p>
					<p class="mt-1 text-xs font-medium text-teal-700">
						{t(
							lang,
							`Diperkirakan selesai dalam ${prediction.estimatedDays} hari.`,
							`Estimated to finish in ${prediction.estimatedDays} days.`
						)}
					</p>
				{:else}
					<p class="mt-2 text-xs font-medium text-zinc-600">
						{t(
							lang,
							'Prediksi belum tersedia. Catat sesi membaca dan pastikan buku berstatus sedang dibaca.',
							'Prediction unavailable. Log reading sessions and make sure the book is currently being read.'
						)}
					</p>
				{/if}
			</div>
		{:else}
			<div class="mt-4 rounded-2xl bg-zinc-50 p-4">
				<p class="text-xs font-medium text-zinc-500">
					{t(lang, 'Data prediksi belum tersedia.', 'Prediction data is not available yet.')}
				</p>
			</div>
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
