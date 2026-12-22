<script lang="ts">
	import { t, type Lang } from '$lib/i18n';
	import Icon from '$lib/components/Icon.svelte';
	import type { CalendarSessionItem, ScheduleDayItem } from '$lib/types';

	interface Props {
		selectedDate?: string;
		todayIso: string;
		scheduleDays: ScheduleDayItem[];
		sessions: CalendarSessionItem[];
		lang?: Lang;
	}

	let {
		selectedDate = $bindable(''),
		todayIso,
		scheduleDays,
		sessions,
		lang = 'id'
	}: Props = $props();

	let viewYear = $state(2026);
	let viewMonth = $state(0); // 0-indexed
	let calendarInitialized = $state(false);

	$effect(() => {
		if (!calendarInitialized) {
			const base = selectedDate || todayIso;
			const parts = base.split('-').map(Number);
			if (parts.length === 3 && Number.isFinite(parts[0]) && Number.isFinite(parts[1])) {
				viewYear = parts[0];
				viewMonth = parts[1] - 1;
			} else {
				const now = new Date();
				viewYear = now.getFullYear();
				viewMonth = now.getMonth();
			}
			if (!selectedDate) {
				selectedDate = todayIso;
			}
			calendarInitialized = true;
		}
	});

	let locale = $derived(lang === 'id' ? 'id-ID' : 'en-US');

	let weekdayHeaders = $derived(
		lang === 'id'
			? ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
			: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
	);

	let monthHeading = $derived(
		new Date(Date.UTC(viewYear, viewMonth, 1)).toLocaleDateString(locale, {
			month: 'long',
			year: 'numeric',
			timeZone: 'UTC'
		})
	);

	let scheduleByDate = $derived.by(() => {
		const map = new Map<string, ScheduleDayItem[]>();
		for (const item of scheduleDays) {
			const arr = map.get(item.scheduledDate) ?? [];
			arr.push(item);
			map.set(item.scheduledDate, arr);
		}
		return map;
	});

	let sessionsByDate = $derived.by(() => {
		const map = new Map<string, CalendarSessionItem[]>();
		for (const s of sessions) {
			const arr = map.get(s.loggedAt) ?? [];
			arr.push(s);
			map.set(s.loggedAt, arr);
		}
		return map;
	});

	interface CalendarCell {
		iso: string;
		dayNum: number;
		inCurrentMonth: boolean;
		isToday: boolean;
		hasCompleted: boolean;
		hasPending: boolean;
		hasMissed: boolean;
		hasLogged: boolean;
		taskCount: number;
	}

	function formatIso(y: number, mZero: number, d: number): string {
		const dt = new Date(Date.UTC(y, mZero, d));
		const yr = dt.getUTCFullYear();
		const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
		const da = String(dt.getUTCDate()).padStart(2, '0');
		return `${yr}-${mo}-${da}`;
	}

	let cells = $derived.by<CalendarCell[]>(() => {
		const firstOfMonth = new Date(Date.UTC(viewYear, viewMonth, 1));
		const firstDow = firstOfMonth.getUTCDay(); // 0=Sun..6=Sat
		const mondayOffset = firstDow === 0 ? 6 : firstDow - 1;
		const daysInMonth = new Date(Date.UTC(viewYear, viewMonth + 1, 0)).getUTCDate();

		const totalSlots = Math.ceil((mondayOffset + daysInMonth) / 7) * 7;
		const result: CalendarCell[] = [];

		for (let i = 0; i < totalSlots; i++) {
			const dayOffset = i - mondayOffset + 1;
			const dt = new Date(Date.UTC(viewYear, viewMonth, dayOffset));
			const iso = formatIso(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
			const inCurrentMonth = dt.getUTCMonth() === viewMonth;
			const dayTasks = scheduleByDate.get(iso) ?? [];
			const dayLogs = sessionsByDate.get(iso) ?? [];

			result.push({
				iso,
				dayNum: dt.getUTCDate(),
				inCurrentMonth,
				isToday: iso === todayIso,
				hasCompleted: dayTasks.some((t) => t.status === 'completed'),
				hasPending: dayTasks.some((t) => t.status === 'pending'),
				hasMissed: dayTasks.some((t) => t.status === 'missed'),
				hasLogged: dayLogs.length > 0,
				taskCount: dayTasks.length
			});
		}
		return result;
	});

	function prevMonth() {
		if (viewMonth === 0) {
			viewYear -= 1;
			viewMonth = 11;
		} else {
			viewMonth -= 1;
		}
	}

	function nextMonth() {
		if (viewMonth === 11) {
			viewYear += 1;
			viewMonth = 0;
		} else {
			viewMonth += 1;
		}
	}

	function jumpToToday() {
		selectedDate = todayIso;
		const parts = todayIso.split('-').map(Number);
		if (parts.length === 3) {
			viewYear = parts[0];
			viewMonth = parts[1] - 1;
		}
	}

	function selectCell(cell: CalendarCell) {
		selectedDate = cell.iso;
		if (!cell.inCurrentMonth) {
			const parts = cell.iso.split('-').map(Number);
			viewYear = parts[0];
			viewMonth = parts[1] - 1;
		}
	}

	let isViewingTodayMonth = $derived.by(() => {
		const parts = todayIso.split('-').map(Number);
		return parts[0] === viewYear && parts[1] - 1 === viewMonth;
	});
</script>

<section
	aria-label={t(lang, 'Kalender Jadwal Baca', 'Reading Schedule Calendar')}
	class="rounded-3xl border border-zinc-200/90 bg-white p-4 shadow-xs sm:p-5"
>
	<!-- Month Controls -->
	<div class="mb-4 flex items-center justify-between gap-2">
		<div class="flex items-center gap-2">
			<button
				type="button"
				onclick={prevMonth}
				aria-label={t(lang, 'Bulan sebelumnya', 'Previous month')}
				class="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-900"
			>
				<Icon name="arrow-left" class="h-4 w-4" />
			</button>
			<h2 class="min-w-[140px] text-center text-sm font-black capitalize tracking-tight text-zinc-900 sm:text-base">
				{monthHeading}
			</h2>
			<button
				type="button"
				onclick={nextMonth}
				aria-label={t(lang, 'Bulan berikutnya', 'Next month')}
				class="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-200 bg-zinc-50 text-zinc-600 transition hover:border-zinc-300 hover:bg-zinc-100 hover:text-zinc-900"
			>
				<Icon name="arrow-right" class="h-4 w-4" />
			</button>
		</div>

		{#if !isViewingTodayMonth || selectedDate !== todayIso}
			<button
				type="button"
				onclick={jumpToToday}
				class="rounded-xl border border-accent/30 bg-accent-subtle px-3 py-1.5 text-xs font-extrabold text-accent-text transition hover:bg-accent-muted"
			>
				{t(lang, 'Hari Ini', 'Today')}
			</button>
		{/if}
	</div>

	<!-- Weekday Headers -->
	<div class="mb-1.5 grid grid-cols-7 gap-1 text-center">
		{#each weekdayHeaders as label (label)}
			<div class="py-1 text-[11px] font-extrabold text-zinc-400 uppercase">{label}</div>
		{/each}
	</div>

	<!-- Calendar Grid -->
	<div class="grid grid-cols-7 gap-1 sm:gap-1.5">
		{#each cells as cell (cell.iso)}
			{@const isSelected = selectedDate === cell.iso}
			<button
				type="button"
				onclick={() => selectCell(cell)}
				aria-label={cell.iso}
				aria-pressed={isSelected}
				class="relative flex min-h-[48px] flex-col items-center justify-center rounded-2xl border-2 px-1 py-1.5 text-xs font-extrabold transition-all sm:min-h-[54px] {isSelected
					? 'border-accent bg-accent text-white shadow-sm'
					: cell.isToday
						? 'border-accent/50 bg-accent-subtle text-accent-text hover:border-accent'
						: cell.inCurrentMonth
							? 'border-transparent bg-zinc-50/70 text-zinc-800 hover:border-zinc-200 hover:bg-zinc-100/80'
							: 'border-transparent bg-transparent text-zinc-300 hover:bg-zinc-50'}"
			>
				<span class="leading-none tabular-nums">{cell.dayNum}</span>

				<!-- Status Indicator Dots -->
				<div class="mt-1.5 flex items-center justify-center gap-0.5 min-h-[6px]">
					{#if cell.hasCompleted || cell.hasLogged}
						<span
							class="h-1.5 w-1.5 rounded-full {isSelected ? 'bg-amber-300' : 'bg-emerald-500'}"
							aria-hidden="true"
						></span>
					{/if}
					{#if cell.hasPending}
						<span
							class="h-1.5 w-1.5 rounded-full {isSelected ? 'bg-teal-200' : 'bg-accent'}"
							aria-hidden="true"
						></span>
					{/if}
					{#if cell.hasMissed}
						<span
							class="h-1.5 w-1.5 rounded-full {isSelected ? 'bg-red-200' : 'bg-red-400'}"
							aria-hidden="true"
						></span>
					{/if}
				</div>
			</button>
		{/each}
	</div>

	<!-- Legend -->
	<div class="mt-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 border-t border-zinc-100 pt-3 text-[11px] font-bold text-zinc-500">
		<span class="inline-flex items-center gap-1.5">
			<span class="h-2 w-2 rounded-full bg-emerald-500"></span>
			{t(lang, 'Selesai / Tercatat', 'Done / Logged')}
		</span>
		<span class="inline-flex items-center gap-1.5">
			<span class="h-2 w-2 rounded-full bg-accent"></span>
			{t(lang, 'Terjadwal', 'Scheduled')}
		</span>
		<span class="inline-flex items-center gap-1.5">
			<span class="h-2 w-2 rounded-full bg-red-400"></span>
			{t(lang, 'Terlewat', 'Missed')}
		</span>
	</div>
</section>
