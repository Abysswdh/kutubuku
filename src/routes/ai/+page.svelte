<script lang="ts">
	import { onMount, tick } from 'svelte';
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import {
		GEMINI_STUDIO_URL,
		chatWithKutuAi,
		getStoredGeminiKey,
		saveStoredGeminiKey,
		testGeminiKey,
		type KutuChatTurn
	} from '$lib/ai/gemini';
	import type { PageProps } from './$types';
	import Icon from '$lib/components/Icon.svelte';
	import Mascot, { type MascotMood } from '$lib/components/Mascot.svelte';

	let { data }: PageProps = $props();

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let stats = $derived(data.stats);
	let challenge = $derived(data.challenge);
	let books = $derived(data.books);
	let activeSchedules = $derived(data.activeSchedules ?? []);

	let readingBooksCount = $derived(books.filter((b) => b.status === 'reading').length);

	// BYOK Gemini state (browser localStorage only)
	let geminiKey = $state('');
	let keyInput = $state('');
	let showKey = $state(false);
	let testingKey = $state(false);
	let keyError = $state<string | null>(null);

	// Chat state
	let messages = $state<KutuChatTurn[]>([]);
	let input = $state('');
	let sending = $state(false);
	let chatError = $state<string | null>(null);
	let threadEl = $state<HTMLDivElement | null>(null);

	onMount(() => {
		const saved = getStoredGeminiKey();
		if (saved) {
			geminiKey = saved;
		}
	});

	let mascotMood = $derived.by<MascotMood>(() => {
		if (!geminiKey) return 'waving';
		if (sending) return 'thinking';
		if (chatError) return 'sleepy';
		if (messages.length > 0) return 'excited';
		return 'focus';
	});

	let booksSummary = $derived(
		books
			.slice(0, 12)
			.map((b) => `"${b.title}" (${b.status}, ${b.currentPage}/${b.totalPages}p, ${b.genre || 'General'})`)
			.join('; ')
	);

	let schedulesSummary = $derived(
		activeSchedules
			.map(
				(s) =>
					`"${s.recommendedBookTitle}" (${s.targetPagesPerDay}p/session, ${s.activeDaysOfWeek?.length ?? 7}d/wk, target ${s.targetFinishDate ?? '-'}, pred ${s.predictedFinishDate ?? 'none'})`
			)
			.join('; ')
	);

	let challengeSummary = $derived(
		`${challenge.completedBooks}/${challenge.targetBooks} books, ${challenge.completedPages}/${challenge.targetPages} pages in ${challenge.challengeYear}` +
			(schedulesSummary ? ` | Active schedules: ${schedulesSummary}` : '')
	);

	let starterPrompts = $derived([
		{
			title: t(lang, 'Prioritas Hari Ini', "Today's Priority"),
			prompt: t(lang, 'Buku mana di rakku yang paling tepat kubaca hari ini dan berapa halaman?', 'Which book on my shelf should I prioritize today and how many pages?')
		},
		{
			title: t(lang, 'Cek Jadwal & Target', 'Audit My Schedule'),
			prompt: t(lang, 'Evaluasi jadwal bacaku saat ini, apakah terlalu berat atau sudah pas?', 'Review my current reading schedule, is it realistic or too heavy?')
		},
		{
			title: t(lang, 'Evaluasi Target Tahunan', 'Annual Goal Check'),
			prompt: t(lang, 'Bagaimana progres tantangan baca tahunanku dan apa langkah paling efektif minggu ini?', 'How is my annual reading challenge looking and what should I focus on this week?')
		},
		{
			title: t(lang, 'Tips Anti-Bolong Streak', 'Keep My Streak Alive'),
			prompt: t(lang, 'Beri 3 strategi singkat biar streak bacaku konsisten walau lagi sibuk.', 'Give me 3 short strategies to protect my reading streak on busy days.')
		}
	]);

	async function handleConnectKey(e: SubmitEvent) {
		e.preventDefault();
		const trimmed = keyInput.trim();
		if (!trimmed || testingKey) return;
		testingKey = true;
		keyError = null;
		try {
			const res = await testGeminiKey(trimmed, lang);
			if (!res.ok) {
				keyError = res.message;
				return;
			}
			saveStoredGeminiKey(trimmed);
			geminiKey = trimmed;
			keyInput = '';
		} finally {
			testingKey = false;
		}
	}

	async function scrollThreadToBottom() {
		await tick();
		if (threadEl) {
			threadEl.scrollTop = threadEl.scrollHeight;
		}
	}

	async function sendPrompt(text: string) {
		const trimmed = text.trim();
		if (!trimmed || !geminiKey || sending) return;

		chatError = null;
		const priorHistory = [...messages];
		messages = [...messages, { role: 'user', text: trimmed }];
		input = '';
		sending = true;
		await scrollThreadToBottom();

		try {
			const res = await chatWithKutuAi({
				apiKey: geminiKey,
				userName: stats.userName ?? 'Pembaca',
				streakDays: stats.streakDays,
				totalXp: stats.totalXp,
				currentLevel: stats.currentLevel,
				challengeSummary,
				booksSummary,
				history: priorHistory,
				message: trimmed,
				lang
			});

			if (!res.ok || !res.reply) {
				chatError = res.error ?? t(lang, 'Kutu AI gagal merespons.', 'Kutu AI could not respond.');
				return;
			}

			messages = [...messages, { role: 'assistant', text: res.reply }];
			await scrollThreadToBottom();
		} finally {
			sending = false;
		}
	}

	function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		void sendPrompt(input);
	}
</script>

<svelte:head>
	<title>Kutu AI | Kutubuku</title>
</svelte:head>

<div class="space-y-5">
	<!-- Blue Gemini Hero Banner with Expressive Reactive Kutu Mascot -->
	<section class="relative overflow-hidden rounded-3xl bg-gradient-to-br from-blue-700 via-blue-800 to-sky-900 p-5 text-white shadow-md sm:p-6">
		<div class="pointer-events-none absolute -top-20 -right-16 h-52 w-52 rounded-full bg-sky-300/20 blur-3xl"></div>
		<div class="pointer-events-none absolute -bottom-20 -left-16 h-44 w-44 rounded-full bg-blue-400/15 blur-2xl"></div>

		<div class="relative flex flex-col items-center gap-4 text-center sm:flex-row sm:items-center sm:text-left">
			<div class="shrink-0 drop-shadow-[0_10px_22px_rgba(0,0,0,0.28)]">
				<Mascot
					mood={mascotMood}
					size="lg"
					animated={false}
					interactive={false}
					class="w-28 sm:w-32"
					label={t(lang, 'Maskot Kutu AI', 'Kutu AI mascot')}
				/>
			</div>

			<div class="min-w-0 flex-1 space-y-2">
				<h1 class="text-xl font-black tracking-tight text-white sm:text-2xl">
					{sending
						? t(lang, 'Kutu sedang menganalisis datamu...', 'Kutu is analyzing your stats...')
						: t(lang, 'Teman Diskusi & Pelatih Bacamu', 'Your Personal Reading Coach')}
				</h1>

				<p class="text-xs font-medium leading-relaxed text-blue-100/90">
					{t(
						lang,
						'Kutu AI membaca rak buku, jadwal aktif, streak, dan target tahunanmu untuk memberi saran baca yang spesifik buatmu.',
						'Kutu AI reads your bookshelf, active schedules, streak, and annual target to give tailored reading guidance.'
					)}
				</p>

				<!-- Live DB Context Chips -->
				<div class="flex flex-wrap items-center justify-center gap-1.5 pt-1 sm:justify-start">
					<span class="rounded-lg bg-white/14 px-2.5 py-1 text-[11px] font-bold text-white">
						{readingBooksCount} {t(lang, 'buku aktif', 'reading')}
					</span>
					<span class="rounded-lg bg-white/14 px-2.5 py-1 text-[11px] font-bold text-white">
						{activeSchedules.length} {t(lang, 'jadwal', 'schedules')}
					</span>
					<span class="rounded-lg bg-white/14 px-2.5 py-1 text-[11px] font-bold text-white">
						{stats.streakDays} {t(lang, 'hari streak', 'day streak')}
					</span>
					<span class="rounded-lg bg-white/14 px-2.5 py-1 text-[11px] font-bold text-white">
						{challenge.completedBooks}/{challenge.targetBooks} {t(lang, 'target', 'goal')}
					</span>
				</div>
			</div>
		</div>
	</section>

	{#if !geminiKey}
		<!-- Inline Blue BYOK Activation Card -->
		<section class="rounded-3xl border-2 border-ai-muted bg-gradient-to-br from-ai-subtle/85 via-white to-sky-50/50 p-5 shadow-xs space-y-4">
			<div class="flex flex-wrap items-center justify-between gap-2">
				<div class="flex items-center gap-2.5">
					<span class="flex h-9 w-9 items-center justify-center rounded-xl bg-ai text-white">
						<Icon name="gemini" class="h-4 w-4" />
					</span>
					<div>
						<h2 class="text-sm font-black text-ai-text">
							{t(lang, 'Aktifkan Kutu AI Gratis', 'Activate Kutu AI Free')}
						</h2>
						<p class="text-xs font-medium text-ai-text/70">
							{t(lang, 'Gunakan Google Gemini API Key pribadimu, disimpan lokal di browser ini.', 'Use your free Google Gemini API key, stored locally in this browser only.')}
						</p>
					</div>
				</div>
				<a
					href={GEMINI_STUDIO_URL}
					target="_blank"
					rel="noopener noreferrer"
					class="inline-flex items-center gap-1 rounded-xl bg-ai px-3 py-1.5 text-xs font-extrabold text-white transition hover:bg-ai-hover"
				>
					<span>{t(lang, 'Ambil Key Gratis', 'Get Free Key')}</span>
					<Icon name="arrow-right" class="h-3.5 w-3.5" />
				</a>
			</div>

			<form onsubmit={handleConnectKey} class="space-y-3">
				<div class="flex gap-2">
					<input
						type={showKey ? 'text' : 'password'}
						autocomplete="off"
						spellcheck="false"
						bind:value={keyInput}
						placeholder="AIzaSy..."
						class="min-w-0 flex-1 rounded-xl border-2 border-ai-muted bg-white px-3.5 py-2.5 text-xs font-mono font-semibold text-zinc-900 focus:border-ai focus:outline-none"
					/>
					<button
						type="button"
						onclick={() => (showKey = !showKey)}
						class="shrink-0 rounded-xl border-2 border-ai-muted bg-white px-3 text-xs font-extrabold text-ai-text hover:bg-ai-subtle"
					>
						{showKey ? t(lang, 'Sembunyikan', 'Hide') : t(lang, 'Lihat', 'Show')}
					</button>
				</div>

				{#if keyError}
					<div class="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
						<Icon name="alert-triangle" class="h-4 w-4 shrink-0" />
						<span>{keyError}</span>
					</div>
				{/if}

				<button
					type="submit"
					disabled={testingKey || keyInput.trim().length < 15}
					class="btn-tactile flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border-blue-900 bg-ai px-4 py-2.5 text-xs font-extrabold tracking-wider text-white uppercase hover:bg-ai-hover disabled:opacity-45"
				>
					<Icon name="gemini" class="h-4 w-4" />
					<span>{testingKey ? t(lang, 'Menguji koneksi...', 'Testing connection...') : t(lang, 'Tes & Aktifkan Kutu AI', 'Test & Activate Kutu AI')}</span>
				</button>
			</form>

			<p class="flex items-center gap-1.5 text-[11px] font-semibold text-ai-text/65">
				<Icon name="lock" class="h-3.5 w-3.5 shrink-0" />
				<span>{t(lang, 'Kunci hanya tersimpan di browsermu (localStorage) dan tidak masuk database Kutubuku.', 'Saved locally in your browser (localStorage), never stored in the Kutubuku database.')}</span>
			</p>
		</section>
	{:else}
		<!-- Connected Kutu AI Workspace -->
		<section class="flex flex-col rounded-3xl border-2 border-ai-muted bg-white shadow-xs overflow-hidden">
			<!-- Message Area -->
			<div bind:this={threadEl} class="min-h-[300px] max-h-[52dvh] space-y-3.5 overflow-y-auto p-4 sm:p-5">
				{#if messages.length === 0}
					<div class="space-y-4 py-2">
						<div class="flex items-start gap-3 rounded-2xl border border-ai-muted bg-ai-subtle/60 p-3.5">
							<div class="flex h-10 w-10 shrink-0 items-end justify-center overflow-hidden rounded-xl border border-ai-muted bg-white pt-0.5">
								<Mascot mood="excited" size="sm" headOnly={true} animated={false} interactive={false} class="h-[92%] w-[92%]" label="Kutu AI" />
							</div>
							<div class="space-y-1 text-xs">
								<p class="font-black text-ai-text">
									{t(lang, `Halo ${stats.userName?.split(/\s+/)[0] ?? ''}! Mau bahas bacaan apa hari ini?`, `Hi ${stats.userName?.split(/\s+/)[0] ?? ''}! What reading topic can I help with today?`)}
								</p>
								<p class="font-medium leading-relaxed text-zinc-600">
									{t(lang, 'Pilih salah satu kartu cepat di bawah atau ketik pertanyaanmu sendiri.', 'Pick one of the quick prompts below or type your own question.')}
								</p>
							</div>
						</div>

						<div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
							{#each starterPrompts as item (item.title)}
								<button
									type="button"
									disabled={sending}
									onclick={() => sendPrompt(item.prompt)}
									class="group flex flex-col gap-1 rounded-2xl border-2 border-ai-muted/80 bg-white p-3.5 text-left transition hover:border-ai hover:bg-ai-subtle/50 disabled:opacity-50"
								>
									<span class="inline-flex items-center gap-1.5 text-xs font-black text-ai-text group-hover:text-ai">
										<Icon name="gemini" class="h-3 w-3 text-ai" />
										<span>{item.title}</span>
									</span>
									<span class="text-[11px] font-medium leading-snug text-zinc-500">
										{item.prompt}
									</span>
								</button>
							{/each}
						</div>
					</div>
				{:else}
					<div class="flex justify-end">
						<button
							type="button"
							onclick={() => {
								messages = [];
								chatError = null;
							}}
							class="rounded-lg border border-ai-muted bg-white px-2.5 py-1 text-[11px] font-extrabold text-ai transition hover:bg-ai-subtle"
						>
							{t(lang, 'Obrolan Baru', 'New Chat')}
						</button>
					</div>
					{#each messages as msg, i (i)}
						{#if msg.role === 'user'}
							<div class="flex justify-end">
								<div class="max-w-[85%] rounded-2xl rounded-br-md bg-ai px-4 py-2.5 text-xs font-semibold leading-relaxed text-white shadow-2xs sm:text-sm">
									{msg.text}
								</div>
							</div>
						{:else}
							<div class="flex items-start gap-2.5">
								<div class="flex h-9 w-9 shrink-0 items-end justify-center overflow-hidden rounded-xl border border-ai-muted bg-ai-subtle pt-0.5">
									<Mascot mood="excited" size="sm" headOnly={true} animated={false} interactive={false} class="h-[92%] w-[92%]" label="Kutu AI" />
								</div>
								<div class="max-w-[85%] rounded-2xl rounded-bl-md border border-ai-muted bg-ai-subtle/60 px-4 py-2.5 text-xs font-medium leading-relaxed whitespace-pre-line text-zinc-800 sm:text-sm">
									{msg.text}
								</div>
							</div>
						{/if}
					{/each}

					{#if sending}
						<div class="flex items-center gap-2.5">
							<div class="flex h-9 w-9 shrink-0 items-end justify-center overflow-hidden rounded-xl border border-ai-muted bg-ai-subtle pt-0.5">
								<Mascot mood="thinking" size="sm" headOnly={true} animated={false} interactive={false} class="h-[92%] w-[92%]" label="Kutu AI" />
							</div>
							<div class="inline-flex items-center gap-2 rounded-2xl border border-ai-muted bg-ai-subtle px-3.5 py-2 text-xs font-bold text-ai">
								<Icon name="gemini" class="h-3.5 w-3.5 animate-pulse" />
								<span>{t(lang, 'Kutu AI sedang menyusun jawaban...', 'Kutu AI is writing a response...')}</span>
							</div>
						</div>
					{/if}
				{/if}

				{#if chatError}
					<div class="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
						<Icon name="alert-triangle" class="h-4 w-4 shrink-0" />
						<span>{chatError}</span>
					</div>
				{/if}
			</div>

			<!-- Composer -->
			<form
				onsubmit={handleSubmit}
				class="flex items-center gap-2 border-t border-ai-muted/80 bg-ai-subtle/40 p-3 sm:p-4"
			>
				<input
					type="text"
					bind:value={input}
					maxlength="600"
					disabled={sending}
					placeholder={t(lang, 'Tanya Kutu AI tentang buku, jadwal, atau target bacamu...', 'Ask Kutu AI about your books, schedule, or reading goals...')}
					class="min-w-0 flex-1 rounded-xl border-2 border-ai-muted bg-white px-4 py-2.5 text-xs font-semibold text-zinc-900 placeholder:text-zinc-400 focus:border-ai focus:outline-none disabled:opacity-60 sm:text-sm"
				/>
				<button
					type="submit"
					disabled={sending || !input.trim()}
					aria-label={t(lang, 'Kirim pesan', 'Send message')}
					class="btn-tactile flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border-blue-900 bg-ai text-white transition hover:bg-ai-hover disabled:opacity-45"
				>
					<Icon name="send" class="h-4 w-4" />
				</button>
			</form>
		</section>
	{/if}
</div>
