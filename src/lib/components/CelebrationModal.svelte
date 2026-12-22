<script lang="ts">
	import { fade, scale } from 'svelte/transition';
	import { t, type Lang } from '$lib/i18n';
	import ConfettiBurst from '$lib/components/ConfettiBurst.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Mascot from '$lib/components/Mascot.svelte';
	import ProgressBar from '$lib/components/ProgressBar.svelte';

	interface Props {
		open: boolean;
		lang?: Lang;
		xpEarned: number;
		pagesRead: number;
		newStreak: number;
		streakExtended?: boolean;
		totalXp: number;
		currentLevel: number;
		previousLevel?: number;
		isGoalNewlyMet?: boolean;
		bookFinished?: boolean;
		bookTitle: string;
		newlyUnlockedBadges?: { id: string; title: string; description: string }[];
		onClose: () => void;
	}

	let {
		open,
		lang = 'id',
		xpEarned,
		pagesRead,
		newStreak,
		streakExtended = false,
		totalXp,
		currentLevel,
		previousLevel = currentLevel,
		isGoalNewlyMet = false,
		bookFinished = false,
		bookTitle,
		newlyUnlockedBadges = [],
		onClose
	}: Props = $props();

	let leveledUp = $derived(currentLevel > previousLevel);
	let xpInCurrentTier = $derived(totalXp % 200);
	let locale = $derived(lang === 'id' ? 'id-ID' : 'en-US');

	let headline = $derived.by(() => {
		if (bookFinished) return t(lang, 'Buku Tuntas!', 'Book Finished!');
		if (leveledUp) return t(lang, `Naik ke Level ${currentLevel}!`, `Leveled Up to Level ${currentLevel}!`);
		if (isGoalNewlyMet) return t(lang, 'Target Harian Tercapai!', 'Daily Goal Complete!');
		if (streakExtended) return t(lang, 'Streak Bertambah!', 'Streak Extended!');
		return t(lang, 'Sesi Baca Tercatat!', 'Reading Session Logged!');
	});

	let subtitle = $derived.by(() => {
		if (bookFinished) {
			return t(
				lang,
				`Keren banget! Kamu berhasil menyelesaikan "${bookTitle}" sampai halaman terakhir.`,
				`Amazing work! You finished "${bookTitle}" from cover to cover.`
			);
		}
		if (isGoalNewlyMet) {
			return t(
				lang,
				`Target harianmu hari ini resmi terpenuhi. Kutu bangga padamu!`,
				`You hit today's reading target. Kutu is cheering for you!`
			);
		}
		if (streakExtended) {
			return t(
				lang,
				`Streak bacamu kini ${newStreak} hari berturut-turut! Pertahankan ritmenya.`,
				`Your reading streak is now ${newStreak} days in a row! Keep the momentum going.`
			);
		}
		return t(
			lang,
			`Progres "${bookTitle}" berhasil disimpan dan XP-mu bertambah.`,
			`Progress for "${bookTitle}" is saved and your XP has been added.`
		);
	});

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
		aria-labelledby="celebration-title"
		class="fixed inset-0 z-50 flex items-center justify-center p-4"
	>
		<!-- Backdrop -->
		<button
			type="button"
			transition:fade={{ duration: 160 }}
			aria-label={t(lang, 'Tutup perayaan', 'Close celebration')}
			onclick={onClose}
			class="fixed inset-0 bg-slate-950/55 backdrop-blur-[2px]"
		></button>

		<!-- Modal Card -->
		<div
			transition:scale={{ start: 0.9, duration: 240 }}
			class="relative z-10 w-full max-w-md overflow-hidden rounded-3xl border border-zinc-200 bg-white shadow-2xl"
		>
			<!-- Top Confetti + Deep Teal Banner -->
			<div class="relative overflow-hidden bg-gradient-to-br from-teal-800 via-teal-900 to-emerald-950 px-6 pt-7 pb-6 text-center text-white">
				<ConfettiBurst active={true} />

				<div class="relative mx-auto flex justify-center drop-shadow-[0_12px_20px_rgba(0,0,0,0.28)]">
					<Mascot
						mood="cheering"
						size="lg"
						label={t(lang, 'Kutu merayakan pencapaianmu', 'Kutu celebrating your achievement')}
					/>
				</div>

				<div class="relative mt-2 space-y-1.5">
					{#if leveledUp || bookFinished || isGoalNewlyMet || streakExtended}
						<span class="inline-flex items-center gap-1 rounded-full bg-amber-400/20 px-3 py-1 text-[11px] font-extrabold tracking-wider text-amber-300 uppercase">
							<Icon name={bookFinished ? 'trophy' : streakExtended ? 'flame' : 'zap'} class="h-3.5 w-3.5" filled />
							<span>
								{#if bookFinished}
									{t(lang, 'Pencapaian Besar', 'Milestone Unlocked')}
								{:else if leveledUp}
									Level {currentLevel}
								{:else if isGoalNewlyMet}
									{t(lang, 'Target Harian Selesai', 'Goal Complete')}
								{:else}
									+1 {t(lang, 'Hari Streak', 'Day Streak')}
								{/if}
							</span>
						</span>
					{/if}

					<h2 id="celebration-title" class="text-2xl font-black tracking-tight text-white">
						{headline}
					</h2>
					<p class="mx-auto max-w-xs text-xs font-medium leading-relaxed text-teal-100/85">
						{subtitle}
					</p>
				</div>
			</div>

			<!-- Rewards Breakdown -->
			<div class="space-y-4 p-6">
				<div class="grid grid-cols-3 gap-2.5">
					<div class="rounded-2xl border border-accent/25 bg-accent-subtle p-3 text-center">
						<div class="flex items-center justify-center gap-1 text-lg font-black text-accent-text">
							<Icon name="zap" class="h-4 w-4 text-accent" filled />
							<span>+{xpEarned}</span>
						</div>
						<div class="mt-0.5 text-[10px] font-extrabold text-accent-text/70 uppercase">XP</div>
					</div>

					<div class="rounded-2xl border border-reward-muted bg-reward-subtle p-3 text-center">
						<div class="flex items-center justify-center gap-1 text-lg font-black text-reward-text">
							<Icon name="flame" class="h-4 w-4 text-reward animate-flame" filled />
							<span>{newStreak}</span>
						</div>
						<div class="mt-0.5 text-[10px] font-extrabold text-reward-text/80 uppercase">
							{t(lang, 'Hari Streak', 'Day Streak')}
						</div>
					</div>

					<div class="rounded-2xl border border-zinc-200 bg-zinc-50 p-3 text-center">
						<div class="flex items-center justify-center gap-1 text-lg font-black text-zinc-900">
							<Icon name="book-open" class="h-4 w-4 text-teal-700" />
							<span>+{pagesRead}</span>
						</div>
						<div class="mt-0.5 text-[10px] font-extrabold text-zinc-500 uppercase">
							{t(lang, 'Halaman', 'Pages')}
						</div>
					</div>
				</div>

				<!-- Level Progress -->
				<div class="rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-3.5">
					<div class="mb-1.5 flex items-center justify-between text-xs">
						<span class="font-extrabold text-zinc-800">
							Level {currentLevel} · {totalXp.toLocaleString(locale)} XP
						</span>
						<span class="font-bold text-zinc-500">
							{xpInCurrentTier}/200 XP
						</span>
					</div>
					<ProgressBar value={xpInCurrentTier} max={200} heightClass="h-2" />
				</div>

				<!-- Newly Unlocked Badges -->
				{#if newlyUnlockedBadges.length > 0}
					<div class="rounded-2xl border-2 border-reward-muted bg-reward-subtle/70 p-3.5 space-y-2">
						<div class="flex items-center gap-1.5 text-[11px] font-extrabold tracking-wider text-reward-text uppercase">
							<Icon name="award" class="h-4 w-4 text-reward" />
							<span>
								{t(lang, 'Lencana Baru Terbuka!', 'New Badge Unlocked!')}
							</span>
						</div>
						<div class="space-y-1.5">
							{#each newlyUnlockedBadges as badge (badge.id)}
								<div class="flex items-center gap-2.5 rounded-xl bg-white px-3 py-2 shadow-2xs">
									<span class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-reward text-white">
										<Icon name="trophy" class="h-3.5 w-3.5" />
									</span>
									<div class="min-w-0">
										<div class="truncate text-xs font-extrabold text-zinc-900">{badge.title}</div>
										<div class="truncate text-[11px] font-medium text-zinc-500">{badge.description}</div>
									</div>
								</div>
							{/each}
						</div>
					</div>
				{/if}

				<!-- Action Buttons -->
				<div class="flex gap-2.5 pt-1">
					{#if bookFinished}
						<a
							href="/"
							onclick={onClose}
							class="flex min-h-[46px] items-center justify-center rounded-2xl border-2 border-zinc-200 bg-white px-4 py-2.5 text-xs font-extrabold text-zinc-700 transition hover:bg-zinc-50"
						>
							{t(lang, 'Ke Jurnal', 'To Journal')}
						</a>
					{/if}
					<button
						type="button"
						onclick={onClose}
						class="btn-tactile flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-2xl border-teal-900 bg-accent px-5 py-3 text-sm font-extrabold text-white hover:bg-accent-hover"
					>
						<span>{t(lang, 'Lanjutkan!', 'Awesome, Continue!')}</span>
						<Icon name="arrow-right" class="h-4 w-4" />
					</button>
				</div>
			</div>
		</div>
	</div>
{/if}
