<script lang="ts">
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import type { Book } from '$lib/types';
	import BookCover from './BookCover.svelte';
	import Icon from './Icon.svelte';
	import ProgressBar from './ProgressBar.svelte';

	interface Props {
		book: Book;
		showLogButton?: boolean;
		variant?: 'grid' | 'list';
	}

	let { book, showLogButton = true, variant = 'grid' }: Props = $props();

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let progressPercent = $derived(
		book.totalPages <= 0 ? 0 : Math.min(100, Math.round((book.currentPage / book.totalPages) * 100))
	);

	let statusBadge = $derived.by(() => {
		switch (book.status) {
			case 'reading':
				return { label: t(lang, 'Dibaca', 'Reading'), cls: 'bg-accent text-white' };
			case 'completed':
				return { label: t(lang, 'Selesai', 'Finished'), cls: 'bg-emerald-600 text-white' };
			case 'paused':
				return { label: t(lang, 'Dijeda', 'Paused'), cls: 'bg-amber-500 text-white' };
			case 'dropped':
				return { label: t(lang, 'Berhenti', 'Dropped'), cls: 'bg-red-500 text-white' };
			case 'want_to_read':
				return { label: t(lang, 'Rencana', 'Planned'), cls: 'bg-zinc-700/90 text-white' };
			default:
				return null;
		}
	});

	let ctaLabel = $derived.by(() => {
		if (book.status === 'completed') return t(lang, 'Lihat Detail', 'View Details');
		if (book.status === 'reading') return t(lang, 'Catat Baca', 'Log Reading');
		if (book.status === 'want_to_read') return t(lang, 'Mulai Baca', 'Start Reading');
		return t(lang, 'Buka Buku', 'Open Book');
	});
</script>

{#if variant === 'grid'}
	<article
		class="group relative flex flex-col overflow-hidden rounded-2xl border border-zinc-200/90 bg-white p-3 shadow-xs transition-all hover:-translate-y-0.5 hover:border-accent/40 hover:shadow-md"
	>
		<!-- Vertical Book Cover + Status / Progress Overlay -->
		<a
			href="/books/{book.id}"
			aria-label="{t(lang, 'Buka detail buku', 'Open book details')}: {book.title}"
			class="relative block overflow-hidden rounded-2xl transition-transform group-hover:scale-[1.015]"
		>
			<BookCover title={book.title} author={book.author} genre={book.genre} size="card" />

			{#if statusBadge}
				<span
					class="absolute top-2 left-3.5 rounded-md px-2 py-0.5 text-[9px] font-extrabold tracking-wide uppercase shadow-xs {statusBadge.cls}"
				>
					{statusBadge.label}
				</span>
			{/if}

			<span
				class="absolute right-2 bottom-2 rounded-lg bg-black/60 px-2 py-0.5 text-[10px] font-black text-white backdrop-blur-xs"
			>
				{progressPercent}%
			</span>
		</a>

		<!-- Compact Meta & Progress -->
		<div class="mt-2.5 flex flex-1 flex-col">
			<h3 class="line-clamp-1 text-xs font-extrabold text-zinc-900 sm:text-sm">
				<a href="/books/{book.id}" class="transition-colors hover:text-accent">
					{book.title}
				</a>
			</h3>
			<p class="truncate text-[11px] font-medium text-zinc-500">{book.author}</p>

			<div class="mt-2">
				<div class="mb-1 flex items-center justify-between text-[10px] font-bold text-zinc-400 tabular-nums">
					<span>{book.currentPage}/{book.totalPages} {t(lang, 'hlm', 'p')}</span>
					<span class="truncate max-w-[55%] text-right">{book.genre || t(lang, 'Umum', 'General')}</span>
				</div>
				<div class="h-1.5 w-full overflow-hidden rounded-full bg-zinc-100">
					<div
						class="h-full rounded-full transition-all duration-300 {book.status === 'completed'
							? 'bg-emerald-500'
							: 'bg-accent'}"
						style="width: {progressPercent}%"
					></div>
				</div>
			</div>

			<!-- Bottom Catat Baca CTA -->
			<a
				href="/books/{book.id}"
				class="mt-3 flex min-h-[38px] w-full items-center justify-center gap-1.5 rounded-xl px-2.5 py-2 text-[11px] font-extrabold tracking-wide transition-all {book.status === 'reading'
					? 'btn-tactile border-teal-900 bg-accent text-white hover:bg-accent-hover'
					: book.status === 'completed'
						? 'border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
						: 'border-2 border-zinc-200 bg-zinc-50 text-zinc-700 hover:border-accent/40 hover:bg-accent-subtle hover:text-accent-text'}"
			>
				<Icon
					name={book.status === 'completed' ? 'check-circle' : 'book-open'}
					class="h-3.5 w-3.5 shrink-0"
				/>
				<span class="truncate">{ctaLabel}</span>
			</a>
		</div>
	</article>
{:else}
	<article
		class="group relative overflow-hidden rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs transition-all hover:border-accent/35 hover:shadow-md"
	>
		<div class="flex items-start gap-4">
			<BookCover title={book.title} author={book.author} genre={book.genre} size="sm" />

			<div class="flex min-w-0 flex-1 flex-col">
				<div class="flex items-center justify-between gap-2">
					<div class="flex min-w-0 items-center gap-1.5">
						<span class="truncate rounded-md bg-accent-subtle px-2 py-0.5 text-[10px] font-extrabold text-accent-text uppercase">
							{book.genre || t(lang, 'Umum', 'General')}
						</span>
						{#if statusBadge && book.status !== 'reading'}
							<span class="shrink-0 rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase {statusBadge.cls}">
								{statusBadge.label}
							</span>
						{/if}
					</div>
					<span class="shrink-0 text-xs font-black text-zinc-800">{progressPercent}%</span>
				</div>

				<h3 class="mt-1 truncate text-base font-extrabold text-zinc-900">
					<a
						href="/books/{book.id}"
						class="transition-colors after:absolute after:inset-0 group-hover:text-accent"
					>
						{book.title}
					</a>
				</h3>
				<p class="truncate text-xs font-medium text-zinc-500">{book.author}</p>

				<div class="mt-3">
					<ProgressBar
						value={book.currentPage}
						max={book.totalPages}
						sublabel={t(
							lang,
							`Halaman ${book.currentPage} dari ${book.totalPages}`,
							`Page ${book.currentPage} of ${book.totalPages}`
						)}
						heightClass="h-2"
					/>
				</div>
			</div>
		</div>

		{#if showLogButton}
			<div class="relative z-10 mt-4 border-t border-zinc-100 pt-3">
				<a
					href="/books/{book.id}"
					class="flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl bg-zinc-900 px-4 py-2.5 text-xs font-extrabold tracking-wide text-white uppercase transition-colors hover:bg-accent"
					aria-label="{t(lang, 'Detail & catat sesi untuk', 'View book details and log session for')} {book.title}"
				>
					<span>{t(lang, 'Catat Baca', 'Log Reading')}</span>
					<Icon name="arrow-right" class="h-3.5 w-3.5" />
				</a>
			</div>
		{/if}
	</article>
{/if}
