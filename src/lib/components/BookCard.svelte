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
	}

	let { book, showLogButton = true }: Props = $props();

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let progressPercent = $derived(
		book.totalPages <= 0 ? 0 : Math.round((book.currentPage / book.totalPages) * 100)
	);

	let statusBadge = $derived.by(() => {
		switch (book.status) {
			case 'completed':
				return { label: t(lang, 'Selesai', 'Finished'), cls: 'bg-emerald-50 text-emerald-700' };
			case 'paused':
				return { label: t(lang, 'Dijeda', 'Paused'), cls: 'bg-amber-50 text-amber-700' };
			case 'dropped':
				return { label: t(lang, 'Berhenti', 'Dropped'), cls: 'bg-red-50 text-red-600' };
			case 'want_to_read':
				return { label: t(lang, 'Rencana', 'Planned'), cls: 'bg-zinc-100 text-zinc-600' };
			default:
				return null;
		}
	});
</script>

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
					{#if statusBadge}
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
				<span>{t(lang, 'Lanjut Baca', 'Continue Reading')}</span>
				<Icon name="arrow-right" class="h-3.5 w-3.5" />
			</a>
		</div>
	{/if}
</article>
