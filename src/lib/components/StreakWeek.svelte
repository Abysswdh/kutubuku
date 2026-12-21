<script lang="ts">
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import Icon from '$lib/components/Icon.svelte';
	import type { WeekDayLog } from '$lib/types';

	interface Props {
		days: WeekDayLog[];
	}

	let { days }: Props = $props();
	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');

	const ID_SHORT = ['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'] as const;
	const EN_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

	function localizedDayShort(dateStr: string, fallback: string): string {
		const d = new Date(`${dateStr}T00:00:00Z`);
		if (Number.isNaN(d.getTime())) return fallback;
		const idx = d.getUTCDay();
		return lang === 'id' ? ID_SHORT[idx] : EN_SHORT[idx];
	}
</script>

<div class="rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs">
	<div class="mb-3 flex items-center justify-between gap-2">
		<div class="flex items-center gap-1.5">
			<Icon name="flame" class="h-4 w-4 text-accent" />
			<h3 class="text-xs font-extrabold tracking-wide text-zinc-700 uppercase">
				{t(lang, 'Minggu Ini', 'This Week')}
			</h3>
		</div>
		<span class="text-xs font-semibold text-zinc-500">
			{days.filter((d) => d.hasLogged).length} {t(lang, 'dari 7 hari tercatat', 'of 7 days logged')}
		</span>
	</div>

	<div class="grid grid-cols-7 gap-1.5 sm:gap-2">
		{#each days as day (day.date)}
			{@const label = localizedDayShort(day.date, day.dayName)}
			<div
				class="flex flex-col items-center gap-1.5"
				title="{label}: {day.hasLogged
					? t(lang, `${day.pagesRead} halaman`, `${day.pagesRead} pages`)
					: t(lang, 'Belum ada catatan', 'No reading logged')}"
			>
				<span
					class="text-[11px] font-bold {day.isToday ? 'font-extrabold text-accent' : 'text-zinc-500'}"
				>
					{label}
				</span>

				<div
					class="flex h-9 w-9 items-center justify-center rounded-xl border text-xs font-semibold transition-all {day.hasLogged
						? 'border-accent bg-accent text-white shadow-2xs'
						: day.isToday
							? 'border-dashed border-accent/70 bg-accent-subtle/50 text-accent'
							: 'border-zinc-200 bg-zinc-50 text-zinc-400'}"
				>
					{#if day.hasLogged}
						<Icon name="check" class="h-4 w-4" strokeWidth={3} />
					{:else if day.isToday}
						<span class="h-1.5 w-1.5 rounded-full bg-accent"></span>
					{:else}
						<span class="text-[10px] text-zinc-300">·</span>
					{/if}
				</div>
			</div>
		{/each}
	</div>
</div>
