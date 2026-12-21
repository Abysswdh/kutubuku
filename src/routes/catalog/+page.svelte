<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import BookCover from '$lib/components/BookCover.svelte';
	import GenreSelect from '$lib/components/GenreSelect.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Mascot from '$lib/components/Mascot.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let genres = $derived<string[]>(page.data.genres ?? []);
	let search = $state('');
	let selectedGenre = $state('');
	let addingId = $state<string | null>(null);
	let errorMsg = $state<string | null>(null);

	let catalogGenres = $derived.by(() => {
		const set = new Set<string>(genres);
		for (const b of data.books) {
			if (b.genre) set.add(b.genre);
		}
		return [...set];
	});

	let filtered = $derived.by(() => {
		const q = search.trim().toLowerCase();
		const g = selectedGenre.trim().toLowerCase();
		return data.books.filter((b) => {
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

	async function handleAddToShelf(bookId: string) {
		addingId = bookId;
		errorMsg = null;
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
			await invalidateAll();
		} catch {
			errorMsg = t(lang, 'Koneksi terputus. Coba lagi sebentar.', 'Network error. Please try again.');
		} finally {
			addingId = null;
		}
	}
</script>

<svelte:head>
	<title>{t(lang, 'Katalog Terverifikasi — Kutubuku', 'Verified Catalog — Kutubuku')}</title>
</svelte:head>

<div class="space-y-5">
	<div class="flex items-start justify-between gap-3">
		<div class="min-w-0">
			<h1 class="text-xl font-extrabold tracking-tight text-zinc-900">
				{t(lang, 'Katalog Terverifikasi', 'Verified Catalog')}
			</h1>
			<p class="text-xs font-medium text-zinc-500">
				{t(lang, 'Daftar buku resmi yang telah diverifikasi moderator Kutubuku.', 'Official books verified by Kutubuku moderators.')}
			</p>
		</div>
		<span class="shrink-0 rounded-lg bg-accent-subtle px-2.5 py-1 text-xs font-extrabold text-accent-text">
			{filtered.length} {t(lang, 'buku', 'books')}
		</span>
	</div>

	{#if errorMsg}
		<div class="flex items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
			<span class="inline-flex items-center gap-2">
				<Icon name="alert-triangle" class="h-4 w-4 shrink-0" />
				<span>{errorMsg}</span>
			</span>
			<button type="button" onclick={() => (errorMsg = null)} aria-label={t(lang, 'Tutup', 'Dismiss')}>
				<Icon name="x" class="h-4 w-4" />
			</button>
		</div>
	{/if}

	<!-- Search + Searchable Genre Dropdown Filter -->
	<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-12">
		<div class="relative sm:col-span-7">
			<span class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-zinc-400">
				<Icon name="search" class="h-4 w-4" />
			</span>
			<input
				type="search"
				bind:value={search}
				placeholder={t(lang, 'Cari judul, penulis, atau penerbit...', 'Search title, author, or publisher...')}
				class="w-full rounded-xl border-2 border-zinc-200 bg-white py-2 pr-3.5 pl-10 text-xs font-semibold text-zinc-900 focus:border-accent focus:outline-none"
			/>
		</div>
		<div class="sm:col-span-5">
			<GenreSelect
				bind:value={selectedGenre}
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

	{#if filtered.length === 0}
		<div class="rounded-2xl border-2 border-dashed border-zinc-200 bg-white p-8 text-center space-y-2.5">
			<div class="mx-auto flex justify-center">
				<Mascot mood="thinking" size="lg" label={t(lang, 'Kutu mencari buku', 'Kutu searching for books')} />
			</div>
			<p class="text-xs font-bold text-zinc-500">
				{t(lang, 'Tidak ada buku terverifikasi yang cocok dengan pencarianmu.', 'No verified books matched your search.')}
			</p>
			{#if data.isLoggedIn}
				<a href="/" class="inline-flex items-center gap-1 text-xs font-extrabold text-accent hover:underline">
					<span>{t(lang, 'Tambahkan buku baru dari Jurnal', 'Submit a custom book from your Journal')}</span>
					<Icon name="arrow-right" class="h-3.5 w-3.5" />
				</a>
			{/if}
		</div>
	{:else}
		<div class="space-y-3">
			{#each filtered as book (book.bookId)}
				<article class="flex flex-col gap-3 rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs transition hover:border-accent/30 hover:shadow-md sm:flex-row sm:items-center sm:justify-between">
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
						{#if !data.isLoggedIn}
							<a
								href="/auth?mode=login"
								class="inline-flex w-full items-center justify-center rounded-xl border-2 border-zinc-200 bg-white px-3.5 py-2 text-xs font-extrabold text-zinc-600 transition hover:border-accent hover:text-accent sm:w-auto"
							>
								{t(lang, 'Masuk', 'Sign In')}
							</a>
						{:else if book.onShelf}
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
								disabled={addingId === book.bookId}
								onclick={() => handleAddToShelf(book.bookId)}
								class="btn-tactile inline-flex w-full items-center justify-center gap-1.5 rounded-xl border-teal-900 bg-accent px-3.5 py-2 text-xs font-extrabold text-white shadow-xs hover:bg-accent-hover disabled:opacity-50 sm:w-auto"
							>
								<Icon name="plus" class="h-3.5 w-3.5" />
								<span>{addingId === book.bookId ? t(lang, 'Menambahkan...', 'Adding...') : t(lang, 'Tambah ke Rak', 'Add to Shelf')}</span>
							</button>
						{/if}
					</div>
				</article>
			{/each}
		</div>
	{/if}
</div>
