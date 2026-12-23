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
	import Mascot from '$lib/components/Mascot.svelte';

	let { data }: PageProps = $props();

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let stats = $derived(data.stats);
	let challenge = $derived(data.challenge);
	let books = $derived(data.books);
	let activeSchedules = $derived(data.activeSchedules ?? []);

	let readingBooksCount = $derived(books.filter((b) => b.status === 'reading').length);
	let firstName = $derived((stats.userName ?? '').trim().split(/\s+/)[0] || t(lang, 'Pembaca', 'Reader'));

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
	let bottomAnchor = $state<HTMLDivElement | null>(null);
	let textareaEl = $state<HTMLTextAreaElement | null>(null);

	onMount(() => {
		const saved = getStoredGeminiKey();
		if (saved) {
			geminiKey = saved;
		}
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

	function resizeTextarea() {
		if (!textareaEl) return;
		textareaEl.style.height = 'auto';
		textareaEl.style.height = `${Math.min(textareaEl.scrollHeight, 144)}px`;
	}

	async function scrollToBottom() {
		await tick();
		bottomAnchor?.scrollIntoView({ behavior: 'smooth', block: 'end' });
	}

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

	async function sendPrompt(text: string) {
		const trimmed = text.trim();
		if (!trimmed || !geminiKey || sending) return;

		chatError = null;
		const priorHistory = [...messages];
		messages = [...messages, { role: 'user', text: trimmed }];
		input = '';
		if (textareaEl) {
			textareaEl.style.height = 'auto';
		}
		sending = true;
		await scrollToBottom();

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
			await scrollToBottom();
		} finally {
			sending = false;
		}
	}

	function handleSubmit(e: SubmitEvent) {
		e.preventDefault();
		void sendPrompt(input);
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Enter' && !e.shiftKey) {
			e.preventDefault();
			void sendPrompt(input);
		}
	}

	function startNewChat() {
		messages = [];
		chatError = null;
		input = '';
		if (textareaEl) {
			textareaEl.style.height = 'auto';
		}
	}
</script>

<svelte:head>
	<title>Kutu AI | Kutubuku</title>
</svelte:head>

<div class="flex min-h-[calc(100dvh-11.5rem)] flex-col md:min-h-[calc(100dvh-7.5rem)]">
	{#if !geminiKey}
		<!-- Centered BYOK Activation Canvas -->
		<div class="flex flex-1 flex-col items-center justify-center py-4">
			<div class="w-full max-w-md space-y-5">
				<div class="flex flex-col items-center text-center space-y-2">
					<Mascot
						mood="waving"
						size="lg"
						animated={false}
						interactive={false}
						class="w-24 sm:w-28"
						label={t(lang, 'Maskot Kutu AI', 'Kutu AI mascot')}
					/>
					<h1 class="text-2xl font-black tracking-tight text-zinc-900">
						{t(lang, 'Aktifkan Kutu AI', 'Activate Kutu AI')}
					</h1>
					<p class="max-w-sm text-xs font-medium leading-relaxed text-zinc-500">
						{t(
							lang,
							'Hubungkan Google Gemini API Key pribadimu agar Kutu AI bisa membaca rak buku, jadwal aktif, streak, dan target tahunanmu.',
							'Connect your free Google Gemini API key so Kutu AI can read your bookshelf, active schedules, streak, and annual goal.'
						)}
					</p>
				</div>

				<section class="rounded-3xl border-2 border-ai-muted bg-white p-5 shadow-xs space-y-3.5">
					<form onsubmit={handleConnectKey} class="space-y-3">
						<div class="flex gap-2">
							<input
								type={showKey ? 'text' : 'password'}
								autocomplete="off"
								spellcheck="false"
								bind:value={keyInput}
								placeholder="AIzaSy..."
								class="min-w-0 flex-1 rounded-2xl border-2 border-ai-muted bg-ai-subtle/30 px-4 py-2.5 text-xs font-mono font-semibold text-zinc-900 focus:border-ai focus:bg-white focus:outline-none"
							/>
							<button
								type="button"
								onclick={() => (showKey = !showKey)}
								class="shrink-0 rounded-2xl border-2 border-ai-muted bg-white px-3 text-xs font-extrabold text-ai-text hover:bg-ai-subtle"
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

					<div class="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
						<span class="inline-flex items-center gap-1.5 font-semibold text-zinc-400">
							<Icon name="lock" class="h-3.5 w-3.5 shrink-0" />
							<span>{t(lang, 'Tersimpan lokal di browser ini', 'Stored locally in this browser')}</span>
						</span>
						<a
							href={GEMINI_STUDIO_URL}
							target="_blank"
							rel="noopener noreferrer"
							class="inline-flex items-center gap-1 font-extrabold text-ai hover:underline"
						>
							<span>{t(lang, 'Ambil Key Gratis', 'Get Free Key')}</span>
							<Icon name="arrow-right" class="h-3 w-3" />
						</a>
					</div>
				</section>
			</div>
		</div>
	{:else}
		<!-- Gemini / ChatGPT Web Style Full-Canvas Conversation -->
		{#if messages.length === 0}
			<!-- Open Centered Empty State -->
			<div class="flex flex-1 flex-col items-center justify-center py-6 sm:py-10">
				<div class="w-full max-w-xl space-y-6 text-center">
					<div class="flex flex-col items-center space-y-2.5">
						<Mascot
							mood="focus"
							size="lg"
							animated={false}
							interactive={false}
							class="w-24 sm:w-28"
							label={t(lang, 'Maskot Kutu AI', 'Kutu AI mascot')}
						/>
						<div>
							<h1 class="text-2xl font-black tracking-tight text-zinc-900 sm:text-3xl">
								{t(lang, 'Halo,', 'Hello,')} <span class="text-ai">{firstName}</span>
							</h1>
							<p class="mt-1 text-sm font-semibold text-zinc-500">
								{t(lang, 'Mau bahas bacaan apa hari ini?', 'What reading topic can I help with today?')}
							</p>
						</div>

						<!-- Subtle Live DB Context Line -->
						<div class="flex flex-wrap items-center justify-center gap-1.5 pt-1 text-[11px] font-bold text-zinc-500">
							<span class="rounded-full border border-zinc-200/90 bg-white px-2.5 py-0.5">
								{readingBooksCount} {t(lang, 'buku aktif', 'reading')}
							</span>
							<span class="rounded-full border border-zinc-200/90 bg-white px-2.5 py-0.5">
								{activeSchedules.length} {t(lang, 'jadwal', 'schedules')}
							</span>
							<span class="rounded-full border border-zinc-200/90 bg-white px-2.5 py-0.5">
								{stats.streakDays} {t(lang, 'hari streak', 'day streak')}
							</span>
							<span class="rounded-full border border-zinc-200/90 bg-white px-2.5 py-0.5">
								{challenge.completedBooks}/{challenge.targetBooks} {t(lang, 'target', 'goal')}
							</span>
						</div>
					</div>

					<!-- 2x2 Starter Prompt Suggestions -->
					<div class="grid grid-cols-1 gap-2.5 text-left sm:grid-cols-2">
						{#each starterPrompts as item (item.title)}
							<button
								type="button"
								disabled={sending}
								onclick={() => sendPrompt(item.prompt)}
								class="group flex flex-col gap-1 rounded-2xl border border-zinc-200/90 bg-white p-3.5 shadow-2xs transition hover:border-ai hover:bg-ai-subtle/40 disabled:opacity-50"
							>
								<span class="inline-flex items-center gap-1.5 text-xs font-extrabold text-zinc-800 group-hover:text-ai">
									<Icon name="gemini" class="h-3.5 w-3.5 text-ai" />
									<span>{item.title}</span>
								</span>
								<span class="text-[11px] font-medium leading-snug text-zinc-500">
									{item.prompt}
								</span>
							</button>
						{/each}
					</div>
				</div>
			</div>
		{:else}
			<!-- Active Open Chat Stream -->
			<div class="flex-1 space-y-5 pb-6">
				<div class="flex justify-end">
					<button
						type="button"
						onclick={startNewChat}
						class="inline-flex items-center gap-1.5 rounded-full border border-zinc-200 bg-white px-3 py-1.5 text-xs font-extrabold text-zinc-600 shadow-2xs transition hover:border-ai hover:text-ai"
					>
						<Icon name="plus" class="h-3.5 w-3.5" />
						<span>{t(lang, 'Obrolan Baru', 'New Chat')}</span>
					</button>
				</div>

				{#each messages as msg, i (i)}
					{#if msg.role === 'user'}
						<div class="flex justify-end">
							<div class="max-w-[85%] rounded-3xl rounded-br-lg bg-ai px-4 py-2.5 text-sm font-medium leading-relaxed text-white shadow-xs">
								{msg.text}
							</div>
						</div>
					{:else}
						<div class="flex items-start gap-3">
							<div class="flex h-9 w-9 shrink-0 items-end justify-center overflow-hidden rounded-2xl border border-ai-muted bg-ai-subtle pt-0.5 shadow-2xs">
								<Mascot
									mood="excited"
									size="sm"
									headOnly={true}
									animated={false}
									interactive={false}
									class="h-[92%] w-[92%]"
									label="Kutu AI"
								/>
							</div>
							<div class="min-w-0 flex-1 pt-1 text-sm font-medium leading-relaxed whitespace-pre-line text-zinc-800">
								{msg.text}
							</div>
						</div>
					{/if}
				{/each}

				{#if sending}
					<div class="flex items-center gap-3">
						<div class="flex h-9 w-9 shrink-0 items-end justify-center overflow-hidden rounded-2xl border border-ai-muted bg-ai-subtle pt-0.5 shadow-2xs">
							<Mascot
								mood="thinking"
								size="sm"
								headOnly={true}
								animated={false}
								interactive={false}
								class="h-[92%] w-[92%]"
								label="Kutu AI"
							/>
						</div>
						<div class="inline-flex items-center gap-2 text-xs font-bold text-ai">
							<Icon name="gemini" class="h-3.5 w-3.5 animate-pulse" />
							<span>{t(lang, 'Kutu AI sedang menyusun jawaban...', 'Kutu AI is writing a response...')}</span>
						</div>
					</div>
				{/if}

				{#if chatError}
					<div class="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-700">
						<Icon name="alert-triangle" class="h-4 w-4 shrink-0" />
						<span>{chatError}</span>
					</div>
				{/if}

				<div bind:this={bottomAnchor}></div>
			</div>
		{/if}

		<!-- Sticky Floating Pill Composer (Gemini / ChatGPT Style) -->
		<div class="sticky bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-20 -mx-1 bg-gradient-to-t from-[#f6f8f7] via-[#f6f8f7]/95 to-transparent px-1 pt-4 pb-1 md:bottom-3">
			<form
				onsubmit={handleSubmit}
				class="flex items-end gap-2 rounded-3xl border-2 border-zinc-200/90 bg-white p-2 pl-4 shadow-md transition focus-within:border-ai focus-within:shadow-lg"
			>
				<textarea
					bind:this={textareaEl}
					bind:value={input}
					oninput={resizeTextarea}
					onkeydown={handleKeydown}
					rows="1"
					maxlength="600"
					disabled={sending}
					placeholder={t(lang, 'Tanya Kutu AI tentang buku, jadwal, atau target bacamu...', 'Ask Kutu AI about your books, schedule, or reading goals...')}
					class="max-h-36 min-w-0 flex-1 resize-none bg-transparent py-2 text-sm font-medium leading-snug text-zinc-900 placeholder:text-zinc-400 focus:outline-none disabled:opacity-60"
				></textarea>
				<button
					type="submit"
					disabled={sending || !input.trim()}
					aria-label={t(lang, 'Kirim pesan', 'Send message')}
					class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-ai text-white shadow-xs transition hover:bg-ai-hover disabled:bg-zinc-200 disabled:text-zinc-400 disabled:shadow-none"
				>
					<Icon name="send" class="h-4 w-4" />
				</button>
			</form>
		</div>
	{/if}
</div>
