<script lang="ts">
	import { t, type Lang } from '$lib/i18n';
	import ConfettiBurst from '$lib/components/ConfettiBurst.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Mascot from '$lib/components/Mascot.svelte';

	interface Props {
		bookId: string;
		lang?: Lang;
		onApplyDuration: (hours: number, minutes: number) => void;
	}

	let { bookId, lang = 'id', onApplyDuration }: Props = $props();

	const TARGET_PRESETS = [15, 25, 45, 60];

	let targetMinutes = $state<number>(25);
	let accumulatedMs = $state(0);
	let startedAt = $state<number | null>(null);
	let nowMs = $state(Date.now());
	let appliedNotice = $state<string | null>(null);
	let loadedKey = $state<string | null>(null);

	let storageKey = $derived(`kutubuku_timer_${bookId}`);

	// Restore persisted timer state for this book
	$effect(() => {
		const key = storageKey;
		if (typeof window === 'undefined' || loadedKey === key) return;
		loadedKey = key;
		appliedNotice = null;
		targetMinutes = 25;
		try {
			const raw = localStorage.getItem(key);
			if (raw) {
				const parsed = JSON.parse(raw);
				accumulatedMs = Number(parsed.accumulatedMs) || 0;
				startedAt = typeof parsed.startedAt === 'number' ? parsed.startedAt : null;
				if (typeof parsed.targetMinutes === 'number' && parsed.targetMinutes >= 0) {
					targetMinutes = parsed.targetMinutes;
				}
			} else {
				accumulatedMs = 0;
				startedAt = null;
			}
		} catch {
			accumulatedMs = 0;
			startedAt = null;
		}
		nowMs = Date.now();
	});

	// Persist timer state when it changes
	$effect(() => {
		if (typeof window === 'undefined' || loadedKey !== storageKey) return;
		try {
			localStorage.setItem(
				storageKey,
				JSON.stringify({ accumulatedMs, startedAt, targetMinutes })
			);
		} catch {
			// Ignore storage errors
		}
	});

	// Live 250ms ticker while running
	$effect(() => {
		if (startedAt === null) return;
		nowMs = Date.now();
		const id = setInterval(() => {
			nowMs = Date.now();
		}, 250);
		return () => clearInterval(id);
	});

	let isRunning = $derived(startedAt !== null);
	let elapsedMs = $derived(
		accumulatedMs + (startedAt !== null ? Math.max(0, nowMs - startedAt) : 0)
	);
	let elapsedSeconds = $derived(Math.floor(elapsedMs / 1000));

	let formattedClock = $derived.by(() => {
		const total = elapsedSeconds;
		const hrs = Math.floor(total / 3600);
		const mins = Math.floor((total % 3600) / 60);
		const secs = total % 60;
		const pad = (n: number) => String(n).padStart(2, '0');
		return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
	});

	let targetSeconds = $derived(Math.max(0, Math.round(Number(targetMinutes) || 0)) * 60);
	let targetProgress = $derived(
		targetSeconds > 0 ? Math.min(100, Math.round((elapsedSeconds / targetSeconds) * 100)) : 0
	);
	let isTargetReached = $derived(targetSeconds > 0 && elapsedSeconds >= targetSeconds);

	function startTimer() {
		if (startedAt !== null) return;
		appliedNotice = null;
		startedAt = Date.now();
		nowMs = startedAt;
	}

	function pauseTimer() {
		if (startedAt === null) return;
		accumulatedMs += Math.max(0, Date.now() - startedAt);
		startedAt = null;
		nowMs = Date.now();
	}

	function resetTimer() {
		accumulatedMs = 0;
		startedAt = null;
		appliedNotice = null;
		nowMs = Date.now();
	}

	function applyElapsedToForm() {
		if (elapsedSeconds <= 0) return;
		if (startedAt !== null) pauseTimer();

		const totalMinutes = Math.max(1, Math.ceil(elapsedSeconds / 60));
		const hrs = Math.floor(totalMinutes / 60);
		const mins = totalMinutes % 60;

		onApplyDuration(hrs, mins);
		appliedNotice =
			hrs > 0
				? t(lang, `Durasi ${hrs} jam ${mins} menit dimasukkan ke form.`, `Applied ${hrs}h ${mins}m to session form.`)
				: t(lang, `Durasi ${mins} menit dimasukkan ke form.`, `Applied ${mins}m to session form.`);
	}
</script>

<section
	aria-labelledby="timer-heading"
	class="relative overflow-hidden rounded-3xl border border-teal-900/10 bg-gradient-to-br from-slate-900 via-teal-950 to-slate-900 p-5 text-white shadow-md"
>
	{#if isTargetReached}
		<ConfettiBurst active={true} />
	{/if}

	<div class="relative flex flex-wrap items-center justify-between gap-2.5">
		<div class="flex min-w-0 flex-1 items-center gap-3">
			<div class="shrink-0 drop-shadow-[0_6px_14px_rgba(0,0,0,0.22)]">
				<Mascot
					mood={isTargetReached ? 'cheering' : isRunning ? 'focus' : accumulatedMs > 0 ? 'thinking' : 'reading'}
					size="md"
					class="h-[76px] w-[76px] sm:h-[104px] sm:w-[104px]"
					label={isTargetReached
						? t(lang, 'Kutu merayakan target tercapai', 'Kutu celebrating target reached')
						: isRunning
							? t(lang, 'Kutu fokus membaca', 'Kutu focusing')
							: accumulatedMs > 0
								? t(lang, 'Kutu menunggu lanjut membaca', 'Kutu waiting to resume')
								: t(lang, 'Kutu siap membaca', 'Kutu ready to read')}
				/>
			</div>
			<div class="min-w-0">
				<h2 id="timer-heading" class="text-sm font-extrabold tracking-tight text-white">
					{t(lang, 'Stopwatch Baca', 'Reading Stopwatch')}
				</h2>
				<p class="text-[11px] font-medium text-teal-200/75">
					{isTargetReached
						? t(lang, 'Target durasi tercapai! Keren!', 'Target duration reached! Nice work!')
						: isRunning
							? t(lang, 'Kutu ikut menemani sesi bacamu...', 'Kutu is reading along with you...')
							: t(lang, 'Ukur sesi bacamu dan isi durasi otomatis', 'Time your session and auto-fill duration')}
				</p>
			</div>
		</div>

		{#if isTargetReached}
			<span class="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-400/20 px-2.5 py-1 text-[10px] font-extrabold text-amber-300 uppercase">
				<Icon name="check-circle" class="h-3.5 w-3.5" />
				{t(lang, 'Target Tercapai', 'Target Met')}
			</span>
		{:else if isRunning}
			<span class="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-400/15 px-2.5 py-1 text-[10px] font-extrabold text-emerald-300 uppercase">
				<span class="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
				{t(lang, 'Berjalan', 'Running')}
			</span>
		{/if}
	</div>

	<!-- Digital Clock Display -->
	<div class="my-5 text-center">
		<div class="font-mono text-4xl font-black tracking-wider text-white tabular-nums sm:text-5xl">
			{formattedClock}
		</div>
		{#if targetSeconds > 0}
			<div class="mt-3 space-y-1.5">
				<div class="flex items-center justify-between text-[11px] font-bold text-teal-200/80">
					<span>{t(lang, `Target: ${targetMinutes} menit`, `Target: ${targetMinutes} min`)}</span>
					<span>{targetProgress}%</span>
				</div>
				<div class="h-2 w-full overflow-hidden rounded-full bg-white/10">
					<div
						class="h-full rounded-full transition-all duration-300 {isTargetReached
							? 'bg-amber-400'
							: 'bg-teal-400'}"
						style="width: {targetProgress}%"
					></div>
				</div>
			</div>
		{/if}
	</div>

	<!-- Target Duration Chips -->
	<div class="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/5 p-2.5">
		<div class="flex flex-wrap items-center gap-1.5">
			<span class="px-1 text-[11px] font-bold text-teal-200/70">
				{t(lang, 'Target:', 'Target:')}
			</span>
			{#each TARGET_PRESETS as preset (preset)}
				<button
					type="button"
					onclick={() => (targetMinutes = preset)}
					class="rounded-lg px-2.5 py-1 text-[11px] font-extrabold transition {targetMinutes === preset
						? 'bg-teal-400 text-slate-950'
						: 'bg-white/10 text-teal-100 hover:bg-white/20'}"
				>
					{preset}m
				</button>
			{/each}
		</div>

		<label class="flex items-center gap-1.5 text-[11px] font-bold text-teal-200/80">
			<span>{t(lang, 'Kustom', 'Custom')}</span>
			<input
				type="number"
				min="0"
				max="600"
				bind:value={targetMinutes}
				aria-label={t(lang, 'Target durasi dalam menit', 'Target duration in minutes')}
				class="w-14 rounded-lg border border-white/15 bg-white/10 px-2 py-1 text-center text-xs font-extrabold text-white focus:border-teal-300 focus:outline-none"
			/>
			<span>m</span>
		</label>
	</div>

	<!-- Stopwatch Controls -->
	<div class="flex flex-wrap items-center gap-2">
		{#if isRunning}
			<button
				type="button"
				onclick={pauseTimer}
				class="btn-tactile inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border-amber-600 bg-amber-400 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-amber-300"
			>
				<Icon name="pause" class="h-4 w-4" filled />
				{t(lang, 'Jeda', 'Pause')}
			</button>
		{:else}
			<button
				type="button"
				onclick={startTimer}
				class="btn-tactile inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl border-teal-700 bg-teal-400 px-4 py-2 text-xs font-extrabold text-slate-950 hover:bg-teal-300"
			>
				<Icon name="play" class="h-4 w-4" filled />
				{elapsedSeconds > 0
					? t(lang, 'Lanjutkan', 'Resume')
					: t(lang, 'Mulai Stopwatch', 'Start Stopwatch')}
			</button>
		{/if}

		<button
			type="button"
			disabled={elapsedSeconds === 0}
			onclick={resetTimer}
			aria-label={t(lang, 'Reset timer', 'Reset timer')}
			class="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3.5 py-2 text-xs font-bold text-white transition hover:bg-white/20 disabled:opacity-35"
		>
			<Icon name="rotate-ccw" class="h-4 w-4" />
			<span class="hidden sm:inline">Reset</span>
		</button>

		<button
			type="button"
			disabled={elapsedSeconds === 0}
			onclick={applyElapsedToForm}
			class="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-teal-300/40 bg-teal-500/20 px-3.5 py-2 text-xs font-extrabold text-teal-100 transition hover:bg-teal-500/30 disabled:opacity-35"
		>
			<Icon name="check" class="h-4 w-4" />
			{t(lang, 'Pakai Durasi', 'Use Duration')}
		</button>
	</div>

	{#if appliedNotice}
		<p class="mt-2.5 flex items-center gap-1.5 text-[11px] font-bold text-teal-300">
			<Icon name="check-circle" class="h-3.5 w-3.5 shrink-0" />
			<span>{appliedNotice}</span>
		</p>
	{/if}
</section>
