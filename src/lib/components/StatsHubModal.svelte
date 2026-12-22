<script lang="ts">
	import { fade, scale } from 'svelte/transition';
	import { t, type Lang } from '$lib/i18n';
	import Icon from '$lib/components/Icon.svelte';
	import Mascot from '$lib/components/Mascot.svelte';
	import ProgressBar from '$lib/components/ProgressBar.svelte';
	import StreakWeek from '$lib/components/StreakWeek.svelte';
	import type { Badge, Book, DailyGoal, UserStats, WeekDayLog } from '$lib/types';

	interface Props {
		open: boolean;
		initialTab?: 'streak' | 'xp';
		stats: UserStats;
		dailyGoal: DailyGoal;
		weekDays: WeekDayLog[];
		badges: Badge[];
		currentlyReading?: Book;
		lang?: Lang;
		onClose: () => void;
	}

	let {
		open,
		initialTab = 'streak',
		stats,
		dailyGoal,
		weekDays,
		badges,
		currentlyReading,
		lang = 'id',
		onClose
	}: Props = $props();

	let activeTab = $state<'streak' | 'xp'>('streak');

	$effect(() => {
		if (open) {
			activeTab = initialTab;
		}
	});

	let locale = $derived(lang === 'id' ? 'id-ID' : 'en-US');
	let hasReadToday = $derived(stats.todayPagesRead > 0);
	let isGoalMet = $derived(stats.todayPagesRead >= dailyGoal.targetPages);
	let xpInCurrentTier = $derived(stats.totalXp % 200);
	let unlockedBadges = $derived(badges.filter((b) => b.isUnlocked));
	let nextBadges = $derived(badges.filter((b) => !b.isUnlocked).slice(0, 3));

	function handleKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') {
			onClose();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<div
		role="dialog"
		aria-modal="true"
		aria-labelledby="stats-hub-title"
		class="fixed inset-0 z-50 flex items-center justify-center p-4"
	>
		<button
			type="button"
			transition:fade={{ duration: 150 }}
			aria-label={t(lang, 'Tutup detail streak & XP', 'Close streak & XP hub')}
			onclick={onClose}
			class="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]"
		></button>

		<div
			transition:scale={{ start: 0.94, duration: 200 }}
			class="relative z-10 max-h-[88dvh] w-full max-w-lg overflow-y-auto rounded-3xl border border-zinc-200 bg-white shadow-2xl"
		>
			<!-- Modal Header -->
			<div class="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-zinc-100 bg-white/95 px-5 py-4 backdrop-blur-xs">
				<h2 id="stats-hub-title" class="text-base font-black tracking-tight text-zinc-900">
					{t(lang, 'Streak & Progres XP', 'Streak & XP Hub')}
				</h2>
				<button
					type="button"
					onclick={onClose}
					aria-label={t(lang, 'Tutup', 'Close')}
					class="flex h-8 w-8 items-center justify-center rounded-xl border border-zinc-200 text-zinc-500 transition hover:bg-zinc-50 hover:text-zinc-900"
				>
					<Icon name="x" class="h-4 w-4" />
				</button>
			</div>

			<div class="space-y-5 p-5">
				<!-- Switcher Tabs -->
				<div class="grid grid-cols-2 gap-1.5 rounded-2xl bg-zinc-100 p-1 text-xs font-extrabold">
					<button
						type="button"
						onclick={() => (activeTab = 'streak')}
						class="inline-flex items-center justify-center gap-1.5 rounded-xl py-2 transition {activeTab === 'streak'
							? 'bg-white text-reward-text shadow-xs'
							: 'text-zinc-500 hover:text-zinc-800'}"
					>
						<Icon name="flame" class="h-4 w-4 text-reward" filled />
						<span>{t(lang, 'Streak Baca', 'Reading Streak')}</span>
					</button>
					<button
						type="button"
						onclick={() => (activeTab = 'xp')}
						class="inline-flex items-center justify-center gap-1.5 rounded-xl py-2 transition {activeTab === 'xp'
							? 'bg-white text-accent-text shadow-xs'
							: 'text-zinc-500 hover:text-zinc-800'}"
					>
						<Icon name="zap" class="h-4 w-4 text-accent" filled />
						<span>{t(lang, 'XP & Level', 'XP & Level')}</span>
					</button>
				</div>

				{#if activeTab === 'streak'}
					<!-- Streak Hero -->
					<div class="flex items-center gap-4 rounded-2xl border border-reward-muted bg-gradient-to-br from-amber-50 via-orange-50/60 to-white p-4">
						<Mascot
							mood={isGoalMet ? 'cheering' : hasReadToday ? 'excited' : 'thinking'}
							size="md"
							class="h-[96px] w-[96px]"
							label={t(lang, 'Status streak Kutu', 'Kutu streak status')}
						/>
						<div class="min-w-0 flex-1 space-y-1">
							<div class="flex items-baseline gap-1.5">
								<span class="text-4xl font-black tracking-tight text-reward-text">
									{stats.streakDays}
								</span>
								<span class="text-sm font-extrabold text-reward">
									{t(lang, 'hari', 'days')}
								</span>
							</div>
							<p class="text-xs font-bold leading-snug text-zinc-700">
								{#if isGoalMet}
									{t(lang, 'Streak & target harianmu hari ini sudah aman!', "Today's streak and daily goal are secured!")}
								{:else if hasReadToday}
									{t(
										lang,
										`Streak hari ini sudah aman (${stats.todayPagesRead} hlm)! ${Math.max(0, dailyGoal.targetPages - stats.todayPagesRead)} hlm lagi untuk target harian.`,
										`Today's streak is safe (${stats.todayPagesRead} p)! ${Math.max(0, dailyGoal.targetPages - stats.todayPagesRead)} more pages for today's goal.`
									)}
								{:else}
									{t(
										lang,
										'Belum ada sesi hari ini. Catat minimal 1 sesi baca agar streak tetap menyala!',
										'No reading logged today yet. Log a quick session to keep your streak alive!'
									)}
								{/if}
							</p>
						</div>
					</div>

					<!-- Streak Metrics -->
					<div class="grid grid-cols-2 gap-3">
						<div class="rounded-2xl border border-zinc-200/80 bg-zinc-50 p-3.5">
							<span class="text-[11px] font-bold text-zinc-500">
								{t(lang, 'Streak Saat Ini', 'Current Streak')}
							</span>
							<div class="mt-1 flex items-center gap-1.5 text-xl font-black text-zinc-900">
								<Icon name="flame" class="h-5 w-5 text-reward" filled />
								<span>{stats.streakDays} {t(lang, 'hari', 'days')}</span>
							</div>
						</div>
						<div class="rounded-2xl border border-zinc-200/80 bg-zinc-50 p-3.5">
							<span class="text-[11px] font-bold text-zinc-500">
								{t(lang, 'Rekor Terpanjang', 'Longest Streak')}
							</span>
							<div class="mt-1 flex items-center gap-1.5 text-xl font-black text-zinc-900">
								<Icon name="trophy" class="h-5 w-5 text-amber-500" />
								<span>{stats.longestStreak ?? stats.streakDays} {t(lang, 'hari', 'days')}</span>
							</div>
						</div>
					</div>

					<!-- 7-Day Activity Strip -->
					{#if weekDays.length > 0}
						<StreakWeek days={weekDays} />
					{/if}

					<!-- Quick Action -->
					{#if !hasReadToday && currentlyReading}
						<a
							href="/books/{currentlyReading.id}"
							onclick={onClose}
							class="btn-tactile flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border-teal-900 bg-accent px-4 py-2.5 text-xs font-extrabold text-white hover:bg-accent-hover"
						>
							<Icon name="book-open" class="h-4 w-4" />
							<span class="truncate">
								{t(lang, 'Catat Baca Sekarang', 'Log Reading Now')} · {currentlyReading.title}
							</span>
							<Icon name="arrow-right" class="h-4 w-4 shrink-0" />
						</a>
					{:else}
						<div class="flex items-center justify-between rounded-2xl border border-zinc-200/80 bg-zinc-50 px-4 py-3 text-xs">
							<span class="font-semibold text-zinc-600">
								{t(lang, 'Atur jadwal & hari baca mingguanmu', 'Adjust your weekly reading schedule')}
							</span>
							<a
								href="/planner"
								onclick={onClose}
								class="inline-flex shrink-0 items-center gap-1 font-extrabold text-accent hover:underline"
							>
								<span>{t(lang, 'Buka Jadwal', 'Open Planner')}</span>
								<Icon name="arrow-right" class="h-3.5 w-3.5" />
							</a>
						</div>
					{/if}
				{:else}
					<!-- XP & Level Hero -->
					<div class="flex items-center gap-4 rounded-2xl border border-accent/25 bg-gradient-to-br from-teal-50 via-emerald-50/50 to-white p-4">
						<Mascot
							mood="excited"
							size="md"
							class="h-[96px] w-[96px]"
							label={t(lang, 'Kutu semangat kumpulkan XP', 'Kutu excited about XP')}
						/>
						<div class="min-w-0 flex-1 space-y-2">
							<div class="flex items-baseline justify-between gap-2">
								<div>
									<span class="rounded-md bg-accent px-2 py-0.5 text-[10px] font-extrabold text-white uppercase">
										Level {stats.currentLevel}
									</span>
									<div class="mt-1 text-2xl font-black tracking-tight text-zinc-900">
										{stats.totalXp.toLocaleString(locale)} XP
									</div>
								</div>
								<span class="text-[11px] font-bold text-zinc-500">
									{200 - xpInCurrentTier} XP {t(lang, 'lagi', 'left')}
								</span>
							</div>
							<ProgressBar
								value={xpInCurrentTier}
								max={200}
								sublabel="{xpInCurrentTier} / 200 XP → Level {stats.currentLevel + 1}"
								heightClass="h-2"
							/>
						</div>
					</div>

					<!-- How XP Works -->
					<div class="grid grid-cols-3 gap-2 text-center">
						<div class="rounded-xl border border-zinc-200/80 bg-zinc-50 p-2.5">
							<div class="text-sm font-black text-accent">+10 XP</div>
							<div class="text-[10px] font-bold text-zinc-500">{t(lang, 'Per Sesi Baca', 'Per Session')}</div>
						</div>
						<div class="rounded-xl border border-zinc-200/80 bg-zinc-50 p-2.5">
							<div class="text-sm font-black text-accent">+1 XP</div>
							<div class="text-[10px] font-bold text-zinc-500">{t(lang, 'Per Halaman', 'Per Page')}</div>
						</div>
						<div class="rounded-xl border border-zinc-200/80 bg-zinc-50 p-2.5">
							<div class="text-sm font-black text-reward-text">200 XP</div>
							<div class="text-[10px] font-bold text-zinc-500">{t(lang, 'Naik 1 Level', 'Per Level')}</div>
						</div>
					</div>

					<!-- Badges Progress -->
					<div class="space-y-2.5">
						<div class="flex items-center justify-between">
							<h3 class="text-xs font-extrabold tracking-wider text-zinc-500 uppercase">
								{t(lang, 'Lencana Pencapaian', 'Achievement Badges')} ({unlockedBadges.length}/{badges.length})
							</h3>
							<a
								href="/profile"
								onclick={onClose}
								class="inline-flex items-center gap-1 text-xs font-extrabold text-accent hover:underline"
							>
								<span>{t(lang, 'Semua di Profil', 'All on Profile')}</span>
								<Icon name="arrow-right" class="h-3 w-3" />
							</a>
						</div>

						{#if nextBadges.length > 0}
							<div class="space-y-2">
								{#each nextBadges as badge (badge.id)}
									<div class="flex items-center justify-between gap-3 rounded-xl border border-zinc-200/80 bg-white px-3.5 py-2.5">
										<div class="flex min-w-0 items-center gap-2.5">
											<span class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-400">
												<Icon name="lock" class="h-4 w-4" />
											</span>
											<div class="min-w-0">
												<div class="truncate text-xs font-extrabold text-zinc-800">{badge.title}</div>
												<div class="truncate text-[11px] font-medium text-zinc-500">{badge.description}</div>
											</div>
										</div>
										<span class="shrink-0 rounded-md bg-zinc-100 px-2 py-0.5 text-[10px] font-bold text-zinc-500 uppercase">
											{t(lang, 'Target', 'Goal')}
										</span>
									</div>
								{/each}
							</div>
						{:else if unlockedBadges.length > 0}
							<div class="rounded-xl border border-reward-muted bg-reward-subtle px-4 py-3 text-center text-xs font-extrabold text-reward-text">
								{t(lang, 'Semua lencana sudah terbuka! Kamu luar biasa!', 'All badges unlocked! You are unstoppable!')}
							</div>
						{/if}
					</div>
				{/if}
			</div>
		</div>
	</div>
{/if}
