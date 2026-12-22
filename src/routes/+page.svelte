<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import type { PageProps } from './$types';
	import type { BookStatus } from '$lib/types';
	import BookCard from '$lib/components/BookCard.svelte';
	import BookCover from '$lib/components/BookCover.svelte';
	import ConfettiBurst from '$lib/components/ConfettiBurst.svelte';
	import GenreSelect from '$lib/components/GenreSelect.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Mascot from '$lib/components/Mascot.svelte';
	import ProgressRing from '$lib/components/ProgressRing.svelte';

	let { data }: PageProps = $props();

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let genres = $derived<string[]>(page.data.genres ?? []);
	let stats = $derived(data.stats);
	let dailyGoal = $derived(data.dailyGoal);
	let currentlyReading = $derived(data.currentlyReading);
	let books = $derived(data.books);

	let isGoalReached = $derived(
		Boolean(stats && dailyGoal && stats.todayPagesRead >= dailyGoal.targetPages)
	);
	let pagesRemaining = $derived(
		stats && dailyGoal ? Math.max(0, dailyGoal.targetPages - stats.todayPagesRead) : 0
	);

	type FilterTab = 'all' | BookStatus;
	let activeFilter = $state<FilterTab>('all');

	let filterTabs = $derived<{ id: FilterTab; label: string }[]>([
		{ id: 'all', label: t(lang, 'Semua', 'All') },
		{ id: 'reading', label: t(lang, 'Dibaca', 'Reading') },
		{ id: 'want_to_read', label: t(lang, 'Rencana', 'Planned') },
		{ id: 'paused', label: t(lang, 'Jeda', 'Paused') },
		{ id: 'completed', label: t(lang, 'Selesai', 'Finished') },
		{ id: 'dropped', label: t(lang, 'Berhenti', 'Dropped') }
	]);

	let filteredBooks = $derived(
		activeFilter === 'all' ? books : books.filter((b) => b.status === activeFilter)
	);

	function countFor(tab: FilterTab): number {
		if (tab === 'all') return books.length;
		return books.filter((b) => b.status === tab).length;
	}

	let showAddForm = $state(false);
	let newTitle = $state('');
	let newAuthor = $state('');
	let newTotalPages = $state('250');
	let newGenre = $state('');
	let newStatus = $state<BookStatus>('reading');
	let isAdding = $state(false);
	let addError = $state<string | null>(null);

	async function handleAddBook(e: SubmitEvent) {
		e.preventDefault();
		if (!newTitle.trim()) return;
		isAdding = true;
		addError = null;

		try {
			const res = await fetch('/api/books', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					title: newTitle.trim(),
					author: newAuthor.trim() || t(lang, 'Penulis tidak diketahui', 'Unknown Author'),
					totalPages: Math.max(1, Number(newTotalPages) || 250),
					genre: newGenre.trim() || 'General',
					status: newStatus
				})
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				addError = json.error ?? t(lang, 'Gagal menambahkan buku.', 'Could not add book.');
				return;
			}
			newTitle = '';
			newAuthor = '';
			newTotalPages = '250';
			newGenre = '';
			showAddForm = false;
			await invalidateAll();
		} catch {
			addError = t(lang, 'Koneksi terputus. Coba lagi sebentar.', 'Network error. Please try again.');
		} finally {
			isAdding = false;
		}
	}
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
						'Kutubuku mengubah koleksi buku fisik maupun digitalmu jadi kebiasaan baca harian — lengkap dengan stopwatch baca, target realistis, streak, dan dukungan Sobat.',
						'Kutubuku turns the physical and digital books you already own into a daily reading habit — with a reading stopwatch, realistic schedules, streaks, and Sobat cheering you on.'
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
				<span class="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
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
	<div class="space-y-6">
		<!-- Header with Quick Add Book Button -->
		<div class="flex items-center justify-between gap-2">
			<div>
				<h1 class="text-xl font-extrabold tracking-tight text-zinc-900">
					{t(lang, 'Jurnal Baca', 'Reading Journal')}
				</h1>
				<p class="text-xs font-medium text-zinc-500">
					{t(lang, 'Catat progres harianmu dan jaga konsistensi.', 'Log daily progress and keep your streak alive.')}
				</p>
			</div>
			<div class="flex items-center gap-2">
				<a
					href="/catalog"
					class="rounded-xl border-2 border-zinc-200 bg-white px-3 py-2 text-xs font-extrabold text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-50"
				>
					{t(lang, 'Katalog', 'Catalog')}
				</a>
				<button
					type="button"
					onclick={() => (showAddForm = !showAddForm)}
					class="inline-flex items-center gap-1 rounded-xl border-2 px-3.5 py-2 text-xs font-extrabold shadow-xs transition {showAddForm
						? 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'
						: 'border-accent bg-accent text-white hover:bg-accent-hover'}"
				>
					<Icon name={showAddForm ? 'x' : 'plus'} class="h-3.5 w-3.5" />
					<span>{showAddForm ? t(lang, 'Tutup', 'Close') : t(lang, 'Tambah Buku', 'Add Book')}</span>
				</button>
			</div>
		</div>

		<!-- Expandable Add Book Card -->
		{#if showAddForm}
			<form
				onsubmit={handleAddBook}
				class="rounded-2xl border-2 border-accent/30 bg-white p-5 shadow-sm space-y-3.5"
			>
				<div class="flex items-center justify-between">
					<h2 class="text-sm font-extrabold text-zinc-900">
						{t(lang, 'Tambah buku ke rakmu', 'Add a book to your shelf')}
					</h2>
					<span class="text-[11px] font-bold text-zinc-400">
						{t(lang, 'Fisik atau digital', 'Physical or digital')}
					</span>
				</div>

				{#if addError}
					<div class="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
						<Icon name="alert-triangle" class="h-4 w-4 shrink-0" />
						<span>{addError}</span>
					</div>
				{/if}

				<div class="space-y-2.5">
					<input
						type="text"
						required
						bind:value={newTitle}
						placeholder={t(lang, 'Judul buku *', 'Book title *')}
						class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
					/>

					<div class="grid grid-cols-2 gap-2.5">
						<input
							type="text"
							bind:value={newAuthor}
							placeholder={t(lang, 'Penulis', 'Author')}
							class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
						/>
						<input
							type="number"
							min="1"
							required
							bind:value={newTotalPages}
							placeholder={t(lang, 'Total halaman *', 'Total pages *')}
							class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
						/>
					</div>

					<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
						<GenreSelect
							bind:value={newGenre}
							{genres}
							placeholder={t(lang, 'Cari atau pilih genre...', 'Search or pick genre...')}
							{lang}
						/>
						<select
							bind:value={newStatus}
							class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-bold text-zinc-800 focus:border-accent focus:bg-white focus:outline-none"
						>
							<option value="reading">{t(lang, 'Sedang dibaca', 'Reading now')}</option>
							<option value="want_to_read">{t(lang, 'Rencana baca', 'Planned')}</option>
							<option value="paused">{t(lang, 'Dijeda', 'Paused')}</option>
							<option value="completed">{t(lang, 'Selesai', 'Finished')}</option>
						</select>
					</div>
				</div>

				<button
					type="submit"
					disabled={isAdding || !newTitle.trim()}
					class="btn-tactile w-full rounded-2xl border-teal-900 bg-accent py-2.5 text-xs font-extrabold tracking-wider text-white uppercase shadow-xs hover:bg-accent-hover disabled:opacity-50"
				>
					{isAdding
						? t(lang, 'Menambahkan...', 'Adding to shelf...')
						: t(lang, 'Simpan Buku', 'Save Book')}
				</button>
			</form>
		{/if}

		<!-- Eye-Catching Deep-Teal Daily Goal Hero Card with Kutu -->
		<section
			aria-labelledby="daily-goal-heading"
			class="relative overflow-hidden rounded-3xl bg-gradient-to-br from-teal-800 via-teal-900 to-emerald-950 p-5 text-white shadow-md sm:p-6"
		>
			<div class="pointer-events-none absolute -top-16 -right-16 h-44 w-44 rounded-full bg-teal-400/15 blur-2xl"></div>
			{#if isGoalReached}
				<ConfettiBurst active={true} />
			{/if}

			<div class="relative flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
				<div class="space-y-1.5 min-w-0 flex-1">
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
							class="h-[88px] w-[88px] sm:h-[112px] sm:w-[112px]"
							label={isGoalReached ? t(lang, 'Kutu bersorak', 'Kutu cheering') : t(lang, 'Kutu membaca', 'Kutu reading')}
						/>
					</div>
					<ProgressRing
						value={stats.todayPagesRead}
						max={dailyGoal.targetPages}
						size={82}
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
					<span class="truncate">{t(lang, 'Catat Sesi Baca', 'Log Reading Session')} · {currentlyReading.title}</span>
					<Icon name="arrow-right" class="h-3.5 w-3.5 shrink-0 text-accent" />
				</a>
			{/if}
		</section>

		<!-- Bookshelf Section with Status Filter Pills -->
		<section aria-labelledby="books-heading" class="space-y-3.5">
			<div class="flex items-center justify-between">
				<h2 id="books-heading" class="text-xs font-extrabold tracking-wider text-zinc-500 uppercase">
					{t(lang, 'Rak Bukumu', 'Your Bookshelf')} ({books.length})
				</h2>
				<span class="text-[11px] font-semibold text-zinc-400">
					{t(lang, 'Ketuk buku untuk catat, edit, atau hapus', 'Tap a book to log, edit, or delete')}
				</span>
			</div>

			<!-- Horizontal Filter Pills -->
			<div class="flex gap-1.5 overflow-x-auto pb-1">
				{#each filterTabs as tab (tab.id)}
					{@const count = countFor(tab.id)}
					{#if tab.id === 'all' || count > 0 || activeFilter === tab.id}
						<button
							type="button"
							onclick={() => (activeFilter = tab.id)}
							class="shrink-0 rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold transition {activeFilter === tab.id
								? 'border-accent bg-accent text-white shadow-2xs'
								: 'border-zinc-200 bg-white text-zinc-600 hover:border-zinc-300'}"
						>
							{tab.label}
							<span class="ml-1 opacity-75">{count}</span>
						</button>
					{/if}
				{/each}
			</div>

			{#if filteredBooks.length === 0}
				<div class="rounded-2xl border-2 border-dashed border-zinc-200 bg-white p-7 text-center space-y-2.5">
					<div class="mx-auto flex justify-center">
						<Mascot mood="sleepy" size="lg" label={t(lang, 'Kutu menunggu buku', 'Kutu waiting for a book')} />
					</div>
					<p class="text-xs font-bold text-zinc-500">
						{books.length === 0
							? t(lang, 'Rak bukumu masih kosong. Tambahkan buku pertamamu!', 'Your bookshelf is empty. Add your first book to start tracking!')
							: t(lang, 'Belum ada buku di kategori ini.', 'No books in this category yet.')}
					</p>
					{#if books.length === 0}
						<button
							type="button"
							onclick={() => (showAddForm = true)}
							class="btn-tactile inline-flex items-center gap-1.5 rounded-xl border-teal-900 bg-accent px-4 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-accent-hover"
						>
							<Icon name="plus" class="h-3.5 w-3.5" />
							<span>{t(lang, 'Tambah Buku Pertama', 'Add Your First Book')}</span>
						</button>
					{/if}
				</div>
			{:else}
				<div class="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
					{#each filteredBooks as book (book.id)}
						<BookCard {book} variant="grid" showLogButton={book.status === 'reading'} />
					{/each}
				</div>
			{/if}
		</section>
	</div>
{/if}
