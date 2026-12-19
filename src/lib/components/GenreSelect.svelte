<script lang="ts">
	import { t, type Lang } from '$lib/i18n';
	import Icon from '$lib/components/Icon.svelte';

	const DEFAULT_GENRES = [
		'Self-Improvement',
		'Productivity',
		'Fiction',
		'Science Fiction',
		'Psychology',
		'Philosophy',
		'Biography',
		'History',
		'Business & Finance',
		'Technology',
		'Science',
		'Fantasy',
		'Mystery & Thriller',
		'Romance',
		'Health & Wellness',
		'Religion & Spirituality',
		'Education',
		'Literature',
		'General'
	];

	interface Props {
		value?: string;
		genres?: string[];
		placeholder?: string;
		allowCustom?: boolean;
		includeAllOption?: boolean;
		allLabel?: string;
		id?: string;
		required?: boolean;
		lang?: Lang;
		inputClass?: string;
	}

	let {
		value = $bindable(''),
		genres = [],
		placeholder,
		allowCustom = true,
		includeAllOption = false,
		allLabel,
		id,
		required = false,
		lang = 'id',
		inputClass = ''
	}: Props = $props();

	let open = $state(false);
	let query = $state('');
	let containerEl: HTMLDivElement | undefined = $state();
	const listboxId = $derived(`${id ?? 'genre'}-listbox`);

	let mergedGenres = $derived.by(() => {
		const seen = new Map<string, string>();
		for (const g of [...genres, ...DEFAULT_GENRES]) {
			const clean = g.trim();
			if (!clean) continue;
			const key = clean.toLowerCase();
			if (!seen.has(key)) seen.set(key, clean);
		}
		return [...seen.values()].sort((a, b) => a.localeCompare(b));
	});

	let filteredGenres = $derived.by(() => {
		const q = query.trim().toLowerCase();
		if (!q) return mergedGenres;
		return mergedGenres.filter((g) => g.toLowerCase().includes(q));
	});

	let hasExactMatch = $derived.by(() => {
		const q = query.trim().toLowerCase();
		if (!q) return true;
		return mergedGenres.some((g) => g.toLowerCase() === q);
	});

	function openDropdown() {
		open = true;
		query = '';
	}

	function selectGenre(next: string) {
		value = next;
		query = '';
		open = false;
	}

	function handleInput(e: Event) {
		const target = e.currentTarget as HTMLInputElement;
		query = target.value;
		if (allowCustom) {
			value = target.value;
		}
		if (!open) open = true;
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			open = false;
			query = '';
		} else if (e.key === 'Enter' && open) {
			e.preventDefault();
			if (filteredGenres.length > 0) {
				selectGenre(filteredGenres[0]);
			} else if (allowCustom && query.trim()) {
				selectGenre(query.trim());
			}
		}
	}

	function handleWindowClick(e: MouseEvent) {
		if (open && containerEl && !containerEl.contains(e.target as Node)) {
			open = false;
			query = '';
		}
	}

	let displayValue = $derived(open ? query : value);
	let effectivePlaceholder = $derived(
		placeholder ??
			(includeAllOption
				? (allLabel ?? t(lang, 'Semua genre', 'All genres'))
				: t(lang, 'Cari atau pilih genre...', 'Search or pick a genre...'))
	);
</script>

<svelte:window onclick={handleWindowClick} />

<div bind:this={containerEl} class="relative">
	<div class="relative flex items-center">
		<span class="pointer-events-none absolute left-3 text-zinc-400">
			<Icon name="search" class="h-3.5 w-3.5" />
		</span>
		<input
			{id}
			type="text"
			{required}
			autocomplete="off"
			value={displayValue}
			placeholder={effectivePlaceholder}
			onfocus={openDropdown}
			oninput={handleInput}
			onkeydown={handleKeydown}
			role="combobox"
			aria-expanded={open}
			aria-controls={listboxId}
			aria-autocomplete="list"
			class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 py-2 pr-14 pl-8 text-xs font-semibold text-zinc-900 transition placeholder:text-zinc-400 focus:border-accent focus:bg-white focus:outline-none {inputClass}"
		/>
		<div class="absolute right-2 flex items-center gap-0.5">
			{#if value}
				<button
					type="button"
					onclick={() => selectGenre('')}
					aria-label={t(lang, 'Hapus genre', 'Clear genre')}
					class="rounded-md p-1 text-zinc-400 transition hover:bg-zinc-200/70 hover:text-zinc-700"
				>
					<Icon name="x" class="h-3.5 w-3.5" />
				</button>
			{/if}
			<button
				type="button"
				onclick={() => (open ? (open = false) : openDropdown())}
				aria-label={t(lang, 'Buka daftar genre', 'Toggle genre list')}
				class="rounded-md p-1 text-zinc-400 transition hover:bg-zinc-200/70 hover:text-zinc-700"
			>
				<Icon name="chevron-down" class="h-3.5 w-3.5 transition-transform {open ? 'rotate-180' : ''}" />
			</button>
		</div>
	</div>

	{#if open}
		<div
			id={listboxId}
			role="listbox"
			class="absolute right-0 left-0 z-40 mt-1.5 max-h-52 overflow-y-auto rounded-xl border-2 border-zinc-200 bg-white p-1 shadow-lg"
		>
			{#if includeAllOption && !query.trim()}
				<button
					type="button"
					role="option"
					aria-selected={value === ''}
					onclick={() => selectGenre('')}
					class="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-bold transition {value === ''
						? 'bg-accent-subtle text-accent-text'
						: 'text-zinc-600 hover:bg-zinc-50'}"
				>
					<span>{allLabel ?? t(lang, 'Semua Genre', 'All Genres')}</span>
					{#if value === ''}
						<Icon name="check" class="h-3.5 w-3.5 text-accent" />
					{/if}
				</button>
			{/if}

			{#each filteredGenres as option (option)}
				{@const selected = value.trim().toLowerCase() === option.toLowerCase()}
				<button
					type="button"
					role="option"
					aria-selected={selected}
					onclick={() => selectGenre(option)}
					class="flex w-full items-center justify-between rounded-lg px-3 py-2 text-left text-xs font-semibold transition {selected
						? 'bg-accent-subtle font-extrabold text-accent-text'
						: 'text-zinc-700 hover:bg-zinc-50'}"
				>
					<span class="truncate">{option}</span>
					{#if selected}
						<Icon name="check" class="h-3.5 w-3.5 shrink-0 text-accent" />
					{/if}
				</button>
			{/each}

			{#if allowCustom && query.trim() && !hasExactMatch}
				<button
					type="button"
					onclick={() => selectGenre(query.trim())}
					class="mt-0.5 flex w-full items-center gap-1.5 rounded-lg border-t border-zinc-100 px-3 py-2 text-left text-xs font-extrabold text-accent transition hover:bg-accent-subtle"
				>
					<Icon name="plus" class="h-3.5 w-3.5 shrink-0" />
					<span class="truncate">
						{t(lang, `Gunakan "${query.trim()}"`, `Use "${query.trim()}"`)}
					</span>
				</button>
			{/if}

			{#if filteredGenres.length === 0 && (!allowCustom || !query.trim())}
				<div class="px-3 py-2.5 text-center text-xs font-medium text-zinc-400">
					{t(lang, 'Genre tidak ditemukan.', 'No genres found.')}
				</div>
			{/if}
		</div>
	{/if}
</div>
