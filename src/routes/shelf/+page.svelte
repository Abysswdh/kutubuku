<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import type { BookStatus } from '$lib/types';
	import type { PageProps } from './$types';
	import BookCard from '$lib/components/BookCard.svelte';
	import BookCover from '$lib/components/BookCover.svelte';
	import GenreSelect from '$lib/components/GenreSelect.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Mascot from '$lib/components/Mascot.svelte';
	import Modal from '$lib/components/Modal.svelte';

	let { data }: PageProps = $props();

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let genres = $derived<string[]>(page.data.genres ?? []);
	let books = $derived(data.books);
	let catalogBooks = $derived(data.catalogBooks);
	let maxConcurrent = $derived(data.stats?.maxConcurrentBooks ?? 3);
	let activeReadingCount = $derived(books.filter((b) => b.status === 'reading').length);

	type MainTab = 'shelf' | 'catalog';
	let mainTab = $state<MainTab>('shelf');
	let tabInitialized = $state(false);

	$effect(() => {
		if (!tabInitialized) {
			mainTab = data.initialTab === 'catalog' ? 'catalog' : 'shelf';
			tabInitialized = true;
		}
	});

	// Personal Shelf filters
	type FilterTab = 'all' | BookStatus;
	let activeFilter = $state<FilterTab>('all');
	let shelfQuery = $state('');

	let filterTabs = $derived<{ id: FilterTab; label: string }[]>([
		{ id: 'all', label: t(lang, 'Semua', 'All') },
		{ id: 'reading', label: t(lang, 'Dibaca', 'Reading') },
		{ id: 'want_to_read', label: t(lang, 'Rencana', 'Planned') },
		{ id: 'paused', label: t(lang, 'Jeda', 'Paused') },
		{ id: 'completed', label: t(lang, 'Selesai', 'Finished') },
		{ id: 'dropped', label: t(lang, 'Berhenti', 'Dropped') }
	]);

	function countFor(tab: FilterTab): number {
		if (tab === 'all') return books.length;
		return books.filter((b) => b.status === tab).length;
	}

	let filteredShelfBooks = $derived.by(() => {
		const q = shelfQuery.trim().toLowerCase();
		return books.filter((b) => {
			if (activeFilter !== 'all' && b.status !== activeFilter) return false;
			if (!q) return true;
			return (
				b.title.toLowerCase().includes(q) ||
				b.author.toLowerCase().includes(q) ||
				(b.genre ?? '').toLowerCase().includes(q)
			);
		});
	});

	// Verified Catalog filters
	let catalogQuery = $state('');
	let selectedCatalogGenre = $state('');
	let addingCatalogId = $state<string | null>(null);
	let toastMsg = $state<string | null>(null);
	let errorMsg = $state<string | null>(null);

	let catalogGenres = $derived.by(() => {
		const set = new Set<string>(genres);
		for (const b of catalogBooks) {
			if (b.genre) set.add(b.genre);
		}
		return [...set];
	});

	let filteredCatalog = $derived.by(() => {
		const q = catalogQuery.trim().toLowerCase();
		const g = selectedCatalogGenre.trim().toLowerCase();
		return catalogBooks.filter((b) => {
			if (g && b.genre.toLowerCase() !== g) return false;
			if (!q) return true;
			return (
				b.title.toLowerCase().includes(q) ||
				b.author.toLowerCase().includes(q) ||
				b.genre.toLowerCase().includes(q) ||
				b.publisher.toLowerCase().includes(q)
			);
		});
	});

	// Add Custom Book Blur Modal
	let showAddModal = $state(false);
	let newTitle = $state('');
	let newAuthor = $state('');
	let newPublisher = $state('');
	let newIsbn13 = $state('');
	let newTotalPages = $state('250');
	let newGenre = $state('');
	let newStatus = $state<BookStatus>('reading');
	let isAddingCustom = $state(false);
	let addModalError = $state<string | null>(null);

	function openAddModal() {
		addModalError = null;
		newStatus = activeReadingCount >= maxConcurrent ? 'want_to_read' : 'reading';
		showAddModal = true;
	}

	async function handleAddCustomBook(e: SubmitEvent) {
		e.preventDefault();
		if (!newTitle.trim()) return;
		isAddingCustom = true;
		addModalError = null;

		try {
			const res = await fetch('/api/books', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					title: newTitle.trim(),
					author: newAuthor.trim() || t(lang, 'Penulis tidak diketahui', 'Unknown Author'),
					publisher: newPublisher.trim() || undefined,
					isbn13: newIsbn13.trim() || undefined,
					totalPages: Math.max(1, Number(newTotalPages) || 250),
					genre: newGenre.trim() || 'General',
					status: newStatus
				})
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				addModalError = json.error ?? t(lang, 'Gagal menambahkan buku.', 'Could not add book.');
				return;
			}
			newTitle = '';
			newAuthor = '';
			newPublisher = '';
			newIsbn13 = '';
			newTotalPages = '250';
			newGenre = '';
			showAddModal = false;
			mainTab = 'shelf';
			toastMsg = t(lang, `"${json.book.title}" ditambahkan ke rakmu!`, `Added "${json.book.title}" to your shelf!`);
			await invalidateAll();
		} catch {
			addModalError = t(lang, 'Koneksi terputus. Coba lagi sebentar.', 'Network error. Please try again.');
		} finally {
			isAddingCustom = false;
		}
	}

	async function handleAddCatalogBook(bookId: string, title: string) {
		addingCatalogId = bookId;
		errorMsg = null;
		toastMsg = null;
		try {
			const res = await fetch('/api/books', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ existingBookId: bookId, status: 'planned' })
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				errorMsg = json.error ?? t(lang, 'Gagal menambahkan buku ke rak.', 'Could not add book to shelf.');
				return;
			}
			toastMsg = t(lang, `"${title}" masuk ke rak Rencana!`, `Added "${title}" to your Planned shelf!`);
			await invalidateAll();
		} catch {
			errorMsg = t(lang, 'Koneksi terputus. Coba lagi sebentar.', 'Network error. Please try again.');
		} finally {
			addingCatalogId = null;
		}
	}
</script>

<svelte:head>
	<title>{t(lang, 'Rak Buku | Kutubuku', 'Bookshelf | Kutubuku')}</title>
</svelte:head>

<div class="space-y-5">
	<!-- Header -->
	<div class="flex flex-wrap items-start justify-between gap-2.5">
		<div>
			<h1 class="text-xl font-extrabold tracking-tight text-zinc-900">
				{t(lang, 'Rak Buku', 'Bookshelf')}
			</h1>
			<p class="text-xs font-medium text-zinc-500">
				{t(lang, 'Kelola koleksi bukumu atau jelajahi katalog terverifikasi.', 'Manage your personal shelf or browse the verified catalog.')}
			</p>
		</div>

		<button
			type="button"
			onclick={openAddModal}
			class="btn-tactile inline-flex shrink-0 items-center gap-1.5 rounded-xl border-teal-900 bg-accent px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-accent-hover"
		>
			<Icon name="plus" class="h-3.5 w-3.5" />
			<span>{t(lang, 'Tambah Buku', 'Add Book')}</span>
		</button>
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

	{#if errorMsg}
		<div class="flex items-center justify-between gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-700">
			<span class="inline-flex items-center gap-2">
				<Icon name="alert-triangle" class="h-4 w-4 shrink-0" />
				<span>{errorMsg}</span>
			</span>
			<button type="button" onclick={() => (errorMsg = null)} aria-label={t(lang, 'Tutup', 'Close')}>
				<Icon name="x" class="h-4 w-4" />
			</button>
		</div>
	{/if}

	<!-- Main 2-Tab Switcher: Rak Saya | Katalog -->
	<div class="grid grid-cols-2 gap-1.5 rounded-2xl border border-zinc-200/80 bg-zinc-100/90 p-1 text-xs font-extrabold">
		<button
			type="button"
			onclick={() => (mainTab = 'shelf')}
			class="flex items-center justify-center gap-1.5 rounded-xl py-2.5 transition {mainTab === 'shelf'
				? 'bg-white text-zinc-900 shadow-xs'
				: 'text-zinc-500 hover:text-zinc-800'}"
		>
			<Icon name="library" class="h-3.5 w-3.5" />
			<span>{t(lang, 'Rak Saya', 'My Shelf')} ({books.length})</span>
		</button>
		<button
			type="button"
			onclick={() => (mainTab = 'catalog')}
			class="flex items-center justify-center gap-1.5 rounded-xl py-2.5 transition {mainTab === 'catalog'
				? 'bg-white text-zinc-900 shadow-xs'
				: 'text-zinc-500 hover:text-zinc-800'}"
		>
			<Icon name="search" class="h-3.5 w-3.5" />
			<span>{t(lang, 'Katalog', 'Catalog')} ({catalogBooks.length})</span>
		</button>
	</div>

	{#if mainTab === 'shelf'}
		<!-- Search + Status Filter Pills -->
		<div class="space-y-3">
			{#if books.length > 0}
				<div class="relative">
					<span class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-zinc-400">
						<Icon name="search" class="h-4 w-4" />
					</span>
					<input
						type="search"
						bind:value={shelfQuery}
						placeholder={t(lang, 'Cari di rak pribadimu...', 'Search your bookshelf...')}
						class="w-full rounded-xl border-2 border-zinc-200 bg-white py-2 pr-3.5 pl-10 text-xs font-semibold text-zinc-900 focus:border-accent focus:outline-none"
					/>
				</div>
			{/if}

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

			{#if filteredShelfBooks.length === 0}
				<div class="rounded-3xl border-2 border-dashed border-zinc-200 bg-white p-8 text-center space-y-3">
					<div class="mx-auto flex justify-center">
						<Mascot mood="sleepy" size="md" label={t(lang, 'Rak kosong', 'Empty shelf')} />
					</div>
					<p class="text-xs font-bold text-zinc-500">
						{books.length === 0
							? t(lang, 'Rak bukumu masih kosong. Tambah buku sendiri atau pilih dari Katalog!', 'Your shelf is empty. Add your own book or pick from the Catalog!')
							: t(lang, 'Tidak ada buku yang cocok dengan filter ini.', 'No books match this filter.')}
					</p>
					<div class="flex flex-wrap items-center justify-center gap-2">
						<button
							type="button"
							onclick={openAddModal}
							class="btn-tactile inline-flex items-center gap-1.5 rounded-xl border-teal-900 bg-accent px-4 py-2 text-xs font-extrabold text-white hover:bg-accent-hover"
						>
							<Icon name="plus" class="h-3.5 w-3.5" />
							<span>{t(lang, 'Tambah Buku', 'Add Book')}</span>
						</button>
						<button
							type="button"
							onclick={() => (mainTab = 'catalog')}
							class="inline-flex items-center gap-1.5 rounded-xl border-2 border-zinc-200 bg-white px-4 py-2 text-xs font-extrabold text-zinc-700 hover:border-accent hover:text-accent"
						>
							<span>{t(lang, 'Lihat Katalog', 'Browse Catalog')}</span>
						</button>
					</div>
				</div>
			{:else}
				<div class="grid grid-cols-2 gap-3.5 sm:grid-cols-3">
					{#each filteredShelfBooks as book (book.id)}
						<BookCard {book} variant="grid" showLogButton={book.status === 'reading'} />
					{/each}
				</div>
			{/if}
		</div>
	{:else}
		<!-- Verified Catalog Tab -->
		<div class="space-y-4">
			<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
				<div class="relative sm:col-span-7">
					<span class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-zinc-400">
						<Icon name="search" class="h-4 w-4" />
					</span>
					<input
						type="search"
						bind:value={catalogQuery}
						placeholder={t(lang, 'Cari judul, penulis, atau penerbit...', 'Search title, author, or publisher...')}
						class="w-full rounded-xl border-2 border-zinc-200 bg-white py-2 pr-3.5 pl-10 text-xs font-semibold text-zinc-900 focus:border-accent focus:outline-none"
					/>
				</div>
				<div class="sm:col-span-5">
					<GenreSelect
						bind:value={selectedCatalogGenre}
						genres={catalogGenres}
						allowCustom={false}
						includeAllOption={true}
						allLabel={t(lang, 'Semua Genre', 'All Genres')}
						placeholder={t(lang, 'Filter genre...', 'Filter genre...')}
						inputClass="bg-white"
						{lang}
					/>
				</div>
			</div>

			{#if filteredCatalog.length === 0}
				<div class="rounded-3xl border-2 border-dashed border-zinc-200 bg-white p-8 text-center space-y-2.5">
					<div class="mx-auto flex justify-center">
						<Mascot mood="thinking" size="md" label={t(lang, 'Tidak ditemukan', 'Not found')} />
					</div>
					<p class="text-xs font-bold text-zinc-500">
						{t(lang, 'Tidak ditemukan di katalog terverifikasi.', 'Not found in the verified catalog.')}
					</p>
					<button
						type="button"
						onclick={() => {
							newTitle = catalogQuery.trim();
							openAddModal();
						}}
						class="inline-flex items-center gap-1 text-xs font-extrabold text-accent hover:underline"
					>
						<span>{t(lang, 'Ajukan & tambahkan buku sendiri', 'Add your own custom book instead')}</span>
						<Icon name="arrow-right" class="h-3.5 w-3.5" />
					</button>
				</div>
			{:else}
				<div class="space-y-2.5">
					{#each filteredCatalog as book (book.bookId)}
						<article class="flex flex-col gap-3 rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs transition hover:border-accent/30 sm:flex-row sm:items-center sm:justify-between">
							<div class="flex min-w-0 items-center gap-3.5">
								<BookCover title={book.title} author={book.author} genre={book.genre} size="sm" />
								<div class="min-w-0 flex-1 space-y-1">
									<div class="flex flex-wrap items-center gap-1.5">
										<span class="inline-flex items-center gap-1 rounded-md bg-accent-subtle px-2 py-0.5 text-[10px] font-extrabold text-accent-text uppercase">
											<Icon name="check" class="h-3 w-3" strokeWidth={2.6} />
											{t(lang, 'Terverifikasi', 'Verified')}
										</span>
										<span class="rounded-md bg-zinc-100 px-2 py-0.5 text-[10px] font-bold text-zinc-500">
											{book.genre}
										</span>
										<span class="text-[11px] font-bold text-zinc-400">
											{book.pageCount} {t(lang, 'hlm', 'p')}
										</span>
									</div>
									<h2 class="truncate text-sm font-extrabold text-zinc-900">{book.title}</h2>
									<p class="truncate text-xs font-semibold text-zinc-500">
										{book.author} · {book.publisher}
									</p>
								</div>
							</div>

							<div class="shrink-0">
								{#if book.onShelf}
									<a
										href="/books/{book.bookId}"
										class="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-accent/25 bg-accent-subtle px-3.5 py-2 text-xs font-extrabold text-accent-text transition hover:bg-accent-muted sm:w-auto"
									>
										<Icon name="check" class="h-3.5 w-3.5" />
										<span>{t(lang, 'Buka di Rak', 'Open on Shelf')}</span>
									</a>
								{:else}
									<button
										type="button"
										disabled={addingCatalogId === book.bookId}
										onclick={() => handleAddCatalogBook(book.bookId, book.title)}
										class="btn-tactile inline-flex w-full items-center justify-center gap-1.5 rounded-xl border-teal-900 bg-accent px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-accent-hover disabled:opacity-50 sm:w-auto"
									>
										<Icon name="plus" class="h-3.5 w-3.5" />
										<span>{addingCatalogId === book.bookId ? t(lang, 'Menambahkan...', 'Adding...') : t(lang, 'Tambah ke Rak', 'Add to Shelf')}</span>
									</button>
								{/if}
							</div>
						</article>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</div>

<!-- Blurred Add Book Modal -->
<Modal
	open={showAddModal}
	title={t(lang, 'Tambah Buku ke Rak', 'Add Book to Shelf')}
	subtitle={t(lang, `${activeReadingCount}/${maxConcurrent} slot sedang dibaca terpakai · fisik atau digital`, `${activeReadingCount}/${maxConcurrent} active reading slots used · physical or digital`)}
	onClose={() => (showAddModal = false)}
>
	<form onsubmit={handleAddCustomBook} class="space-y-3.5">
		{#if addModalError}
			<div class="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
				<Icon name="alert-triangle" class="h-4 w-4 shrink-0" />
				<span>{addModalError}</span>
			</div>
		{/if}

		<label class="block space-y-1">
			<span class="text-xs font-extrabold text-zinc-700">{t(lang, 'Judul Buku *', 'Book Title *')}</span>
			<input
				type="text"
				required
				bind:value={newTitle}
				placeholder={t(lang, 'mis. Filosofi Teras', 'e.g. Atomic Habits')}
				class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
			/>
		</label>

		<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
			<label class="block space-y-1">
				<span class="text-xs font-extrabold text-zinc-700">{t(lang, 'Penulis', 'Author')}</span>
				<input
					type="text"
					bind:value={newAuthor}
					placeholder={t(lang, 'mis. Henry Manampiring', 'e.g. James Clear')}
					class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
				/>
			</label>
			<label class="block space-y-1">
				<span class="text-xs font-extrabold text-zinc-700">{t(lang, 'Total Halaman *', 'Total Pages *')}</span>
				<input
					type="number"
					min="1"
					required
					bind:value={newTotalPages}
					class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-bold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
				/>
			</label>
		</div>

		<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
			<label class="block space-y-1">
				<span class="text-xs font-extrabold text-zinc-700">{t(lang, 'Penerbit (opsional)', 'Publisher (optional)')}</span>
				<input
					type="text"
					bind:value={newPublisher}
					placeholder={t(lang, 'mis. Kompas', 'e.g. Penguin')}
					class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
				/>
			</label>
			<label class="block space-y-1">
				<span class="text-xs font-extrabold text-zinc-700">{t(lang, 'ISBN-13 (opsional)', 'ISBN-13 (optional)')}</span>
				<input
					type="text"
					maxlength="13"
					bind:value={newIsbn13}
					placeholder="9780857197689"
					class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
				/>
			</label>
		</div>

		<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
			<div class="space-y-1">
				<label for="shelf-genre-input" class="block text-xs font-extrabold text-zinc-700">Genre</label>
				<GenreSelect
					id="shelf-genre-input"
					bind:value={newGenre}
					{genres}
					placeholder={t(lang, 'Cari atau pilih genre...', 'Search or pick genre...')}
					{lang}
				/>
			</div>
			<label class="block space-y-1">
				<span class="text-xs font-extrabold text-zinc-700">{t(lang, 'Status Awal', 'Initial Status')}</span>
				<select
					bind:value={newStatus}
					class="h-[42px] w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 text-xs font-bold text-zinc-800 focus:border-accent focus:bg-white focus:outline-none"
				>
					<option value="reading" disabled={activeReadingCount >= maxConcurrent}>
						{t(lang, 'Sedang dibaca', 'Reading now')} {activeReadingCount >= maxConcurrent ? t(lang, '(Penuh)', '(Full)') : ''}
					</option>
					<option value="want_to_read">{t(lang, 'Rencana baca', 'Planned')}</option>
					<option value="paused">{t(lang, 'Dijeda', 'Paused')}</option>
					<option value="completed">{t(lang, 'Selesai', 'Finished')}</option>
				</select>
			</label>
		</div>

		<button
			type="submit"
			disabled={isAddingCustom || !newTitle.trim()}
			class="btn-tactile mt-1 flex min-h-[46px] w-full items-center justify-center rounded-2xl border-teal-900 bg-accent px-4 py-2.5 text-xs font-extrabold tracking-wider text-white uppercase shadow-xs hover:bg-accent-hover disabled:opacity-50"
		>
			{isAddingCustom
				? t(lang, 'Menyimpan...', 'Saving...')
				: t(lang, 'Simpan ke Rak', 'Save to Shelf')}
		</button>
	</form>
</Modal>
