<script lang="ts">
	interface Props {
		title: string;
		author?: string;
		genre?: string;
		size?: 'sm' | 'md' | 'lg' | 'card';
	}

	let { title, author, genre, size = 'md' }: Props = $props();

	let initials = $derived(
		title
			.split(' ')
			.filter((w) => w.length > 0)
			.slice(0, 2)
			.map((w) => w[0].toUpperCase())
			.join('')
	);

	// Distinct rich editorial book-cover palettes by genre
	let genreBgClass = $derived.by(() => {
		const g = (genre || '').toLowerCase();
		if (g.includes('self') || g.includes('habit') || g.includes('health'))
			return 'bg-gradient-to-br from-teal-800 to-emerald-950 text-teal-50';
		if (g.includes('product') || g.includes('business') || g.includes('financ'))
			return 'bg-gradient-to-br from-slate-800 to-slate-950 text-slate-50';
		if (g.includes('fict') || g.includes('novel') || g.includes('literat'))
			return 'bg-gradient-to-br from-indigo-800 to-indigo-950 text-indigo-50';
		if (g.includes('philo') || g.includes('hist') || g.includes('relig'))
			return 'bg-gradient-to-br from-amber-800 to-amber-950 text-amber-50';
		if (g.includes('sci') || g.includes('tech') || g.includes('edu'))
			return 'bg-gradient-to-br from-cyan-800 to-sky-950 text-cyan-50';
		if (g.includes('psych') || g.includes('mind') || g.includes('bio'))
			return 'bg-gradient-to-br from-emerald-800 to-teal-950 text-emerald-50';
		if (g.includes('fantas') || g.includes('myster') || g.includes('thrill'))
			return 'bg-gradient-to-br from-violet-900 to-slate-950 text-violet-50';
		if (g.includes('roman'))
			return 'bg-gradient-to-br from-rose-800 to-rose-950 text-rose-50';
		return 'bg-gradient-to-br from-zinc-800 to-zinc-950 text-zinc-50';
	});

	let sizeClasses = $derived.by(() => {
		switch (size) {
			case 'sm':
				return 'w-14 h-20 p-2 text-[8px] rounded-xl';
			case 'lg':
				return 'w-24 h-36 p-3 text-xs rounded-2xl';
			case 'card':
				return 'w-full aspect-[3/4] p-3.5 text-sm rounded-2xl';
			case 'md':
			default:
				return 'w-16 h-24 p-2.5 text-[9px] rounded-xl';
		}
	});
</script>

<div
	class="relative flex shrink-0 flex-col justify-between overflow-hidden border border-white/15 shadow-sm {genreBgClass} {sizeClasses}"
	aria-hidden="true"
>
	<!-- Book spine crease + subtle light sheen -->
	<div class="pointer-events-none absolute inset-y-0 left-0 {size === 'card' ? 'w-2.5' : 'w-1.5'} bg-black/30"></div>
	<div class="pointer-events-none absolute inset-y-0 {size === 'card' ? 'left-2.5' : 'left-1.5'} w-px bg-white/15"></div>
	<div class="pointer-events-none absolute -top-6 -right-6 {size === 'card' ? 'h-24 w-24' : 'h-14 w-14'} rounded-full bg-white/10 blur-md"></div>

	<!-- Top: Monogram initials -->
	<div class="relative flex items-center justify-between {size === 'card' ? 'pl-2.5' : 'pl-1.5'}">
		<span class="font-mono font-bold tracking-widest opacity-80 {size === 'card' ? 'text-xs' : ''}">{initials}</span>
		<span class="font-semibold uppercase tracking-wider opacity-65 {size === 'card' ? 'rounded-md bg-white/15 px-1.5 py-0.5 text-[9px]' : 'text-[7px]'}">
			{size === 'card' ? (genre ? genre.slice(0, 14) : 'BOOK') : (genre ? genre.slice(0, 4) : 'BOOK')}
		</span>
	</div>

	<!-- Middle: Subtle divider rule -->
	<div class="relative my-auto {size === 'card' ? 'pl-2.5' : 'pl-1.5'} pr-0.5">
		<div class="h-0.5 {size === 'card' ? 'w-8' : 'w-5'} rounded-full bg-white/30"></div>
	</div>

	<!-- Bottom: Title snippet -->
	<div class="relative {size === 'card' ? 'pl-2.5' : 'pl-1.5'}">
		<p class="font-extrabold tracking-tight leading-snug {size === 'card' ? 'line-clamp-3 text-sm' : 'line-clamp-2'}">
			{title}
		</p>
		{#if author && size !== 'sm'}
			<p class="mt-1 truncate opacity-75 {size === 'card' ? 'text-[11px] font-medium' : 'text-[7px]'}">
				{author}
			</p>
		{/if}
	</div>
</div>
