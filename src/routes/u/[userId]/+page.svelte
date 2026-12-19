<script lang="ts">
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import Icon from '$lib/components/Icon.svelte';
	import ProgressBar from '$lib/components/ProgressBar.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let profile = $derived(data.profile);
</script>

<div class="mx-auto max-w-xl space-y-6">
	<!-- Public Reader Card -->
	<section class="overflow-hidden rounded-3xl border border-zinc-200/90 bg-white shadow-sm">
		<div class="bg-gradient-to-r from-teal-800 to-emerald-900 p-6 text-white">
			<div class="flex items-center gap-4">
				<div class="flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl bg-white/15 text-xl font-black text-white ring-1 ring-white/25">
					{profile.initials}
				</div>
				<div class="min-w-0 flex-1">
					<span class="rounded-md bg-white/15 px-2 py-0.5 text-[10px] font-extrabold text-teal-100 uppercase">
						{t(lang, 'Kartu Pembaca Publik', 'Public Reader Card')}
					</span>
					<h1 class="mt-1 truncate text-xl font-black text-white">{profile.userName}</h1>
					<p class="text-xs font-semibold text-teal-100/80">
						Level {profile.currentLevel} · {t(lang, 'Bergabung', 'Joined')} {profile.memberSince}
					</p>
				</div>
			</div>
		</div>

		<div class="grid grid-cols-3 gap-2.5 p-5">
			<div class="rounded-2xl border border-zinc-100 bg-zinc-50 p-3 text-center">
				<div class="flex items-center justify-center gap-1.5 text-lg font-black text-zinc-900">
					<Icon name="flame" class="h-4 w-4 text-reward" filled />
					<span>{profile.streakDays}</span>
				</div>
				<div class="mt-0.5 text-[10px] font-bold text-zinc-400 uppercase">Streak</div>
			</div>
			<div class="rounded-2xl border border-zinc-100 bg-zinc-50 p-3 text-center">
				<div class="flex items-center justify-center gap-1.5 text-lg font-black text-zinc-900">
					<Icon name="zap" class="h-4 w-4 text-accent" filled />
					<span>{profile.totalXp}</span>
				</div>
				<div class="mt-0.5 text-[10px] font-bold text-zinc-400 uppercase">Total XP</div>
			</div>
			<div class="rounded-2xl border border-zinc-100 bg-zinc-50 p-3 text-center">
				<div class="flex items-center justify-center gap-1.5 text-lg font-black text-zinc-900">
					<Icon name="book-open" class="h-4 w-4 text-teal-700" />
					<span>{profile.books.filter((b) => b.status === 'finished').length}</span>
				</div>
				<div class="mt-0.5 text-[10px] font-bold text-zinc-400 uppercase">
					{t(lang, 'Selesai', 'Finished')}
				</div>
			</div>
		</div>
	</section>

	{#if profile.challenge}
		<section class="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs space-y-3">
			<div class="flex items-center justify-between gap-2">
				<div class="flex items-center gap-2">
					<span class="flex h-8 w-8 items-center justify-center rounded-xl bg-reward-subtle text-reward">
						<Icon name="trophy" class="h-4 w-4" />
					</span>
					<h2 class="text-sm font-extrabold text-zinc-900">
						{t(lang, `Tantangan Baca ${profile.challenge.year}`, `${profile.challenge.year} Reading Challenge`)}
					</h2>
				</div>
				<span class="rounded-lg bg-reward-subtle px-2.5 py-0.5 text-[11px] font-extrabold text-reward-text">
					{profile.challenge.completedBooks} / {profile.challenge.targetBooks} {t(lang, 'Buku', 'Books')}
				</span>
			</div>
			<ProgressBar
				value={profile.challenge.completedBooks}
				max={profile.challenge.targetBooks}
				sublabel={t(
					lang,
					`${profile.challenge.completedBooks} dari ${profile.challenge.targetBooks} buku selesai`,
					`${profile.challenge.completedBooks} of ${profile.challenge.targetBooks} books finished`
				)}
				heightClass="h-2"
			/>
		</section>
	{/if}

	{#if profile.badges.length > 0}
		<section class="rounded-2xl border border-zinc-200/90 bg-white p-5 shadow-xs space-y-3">
			<h2 class="text-xs font-extrabold tracking-wider text-zinc-400 uppercase">
				{t(lang, 'Lencana Terbuka', 'Unlocked Badges')} ({profile.badges.length})
			</h2>
			<div class="flex flex-wrap gap-2">
				{#each profile.badges as badge (badge.id)}
					<span class="inline-flex items-center gap-1.5 rounded-xl border border-reward-muted bg-reward-subtle px-3 py-1.5 text-xs font-extrabold text-reward-text">
						<Icon name="award" class="h-3.5 w-3.5 text-reward" />
						<span>{badge.title}</span>
					</span>
				{/each}
			</div>
		</section>
	{/if}

	{#if profile.books.length > 0}
		<section class="space-y-3">
			<h2 class="text-xs font-extrabold tracking-wider text-zinc-400 uppercase">
				{t(lang, 'Rak Buku Publik', 'Public Bookshelf')}
			</h2>
			<div class="space-y-2.5">
				{#each profile.books as book (book.bookId)}
					<div class="rounded-2xl border border-zinc-200/90 bg-white p-4 shadow-xs space-y-2">
						<div class="flex items-center justify-between gap-2">
							<div class="min-w-0">
								<h3 class="truncate text-sm font-extrabold text-zinc-900">{book.title}</h3>
								<p class="truncate text-xs font-semibold text-zinc-500">{book.author}</p>
							</div>
							<span
								class="shrink-0 rounded-lg px-2 py-0.5 text-[10px] font-extrabold uppercase {book.status === 'finished'
									? 'bg-accent-subtle text-accent-text'
									: 'bg-reward-subtle text-reward-text'}"
							>
								{book.status === 'finished'
									? t(lang, 'Selesai', 'Finished')
									: t(lang, 'Dibaca', 'Reading')}
							</span>
						</div>
						<ProgressBar
							value={book.currentPage}
							max={book.totalPages}
							sublabel="{book.currentPage} / {book.totalPages} {t(lang, 'halaman', 'pages')}"
							heightClass="h-1.5"
						/>
					</div>
				{/each}
			</div>
		</section>
	{/if}

	{#if !data.isLoggedIn}
		<section class="rounded-2xl border border-teal-200 bg-gradient-to-br from-teal-800 to-emerald-900 p-6 text-center text-white space-y-3 shadow-sm">
			<p class="text-sm font-extrabold">
				{t(lang, 'Ingin mulai membangun streak bacamu sendiri?', 'Want to build your own reading streak?')}
			</p>
			<a
				href="/auth"
				class="inline-flex items-center gap-1.5 rounded-xl bg-white px-5 py-2.5 text-xs font-extrabold text-teal-900 shadow-xs transition hover:bg-teal-50"
			>
				<span>{t(lang, 'Gabung Kutubuku Gratis', 'Join Kutubuku Free')}</span>
				<Icon name="arrow-right" class="h-3.5 w-3.5" />
			</a>
		</section>
	{/if}
</div>
