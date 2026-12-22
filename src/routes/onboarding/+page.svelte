<script lang="ts">
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import { AVATAR_OPTIONS, normalizeAvatar, type AvatarId } from '$lib/avatar';
	import {
		GEMINI_STUDIO_URL,
		clearStoredGeminiKey,
		generateScheduleAdvice,
		getStoredGeminiKey,
		saveStoredGeminiKey,
		testGeminiKey
	} from '$lib/ai/gemini';
	import BookCover from '$lib/components/BookCover.svelte';
	import ConfettiBurst from '$lib/components/ConfettiBurst.svelte';
	import GenreSelect from '$lib/components/GenreSelect.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import LoadingOverlay from '$lib/components/LoadingOverlay.svelte';
	import Mascot, { type MascotMood } from '$lib/components/Mascot.svelte';
	import UserAvatar from '$lib/components/UserAvatar.svelte';
	import type { PageProps } from './$types';

	interface SelectedShelfBook {
		key: string;
		mode: 'catalog' | 'custom';
		bookId?: string;
		title: string;
		author: string;
		genre: string;
		totalPages: number;
		currentPage: number;
	}

	let { data, form }: PageProps = $props();

	const TOTAL_STEPS = 9;
	const MAX_ONBOARDING_BOOKS = 12;

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let genres = $derived<string[]>(page.data.genres ?? []);

	let step = $state<number>(1);
	let direction = $state<1 | -1>(1);
	let submitting = $state(false);

	// Step 1: Name & Timezone
	let userName = $state('');
	let timezone = $state('Asia/Jakarta');

	// Step 2: Profile Picture (Kutu SVG Avatar)
	let selectedAvatar = $state<AvatarId>('reading');

	// Step 3: Max Concurrent Books
	let maxConcurrentBooks = $state(3);

	// Step 4: Annual Reading Challenge
	let targetBooks = $state(12);
	let targetPages = $state(3600);
	let showCustomGoal = $state(false);

	// Step 5: Preferred Reading Days (ISO 1..7)
	let preferredDays = $state<number[]>([1, 2, 3, 4, 5]);

	// Step 6: Daily Pace Target
	let dailyPagesTarget = $state(20);

	// Step 7: Multi-Book Starter Shelf (Catalog + Custom)
	let bookMode = $state<'catalog' | 'custom'>('catalog');
	let catalogQuery = $state('');
	let selectedBooks = $state<SelectedShelfBook[]>([]);
	let customTitle = $state('');
	let customAuthor = $state('');
	let customGenre = $state('');
	let customPages = $state('250');
	let customCurrentPage = $state('0');
	let customSeq = $state(1);

	// Step 8: Optional Gemini BYOK (stored strictly in browser localStorage)
	let geminiKeyInput = $state('');
	let showGeminiKey = $state(false);
	let testingGemini = $state(false);
	let geminiStatus = $state<{ ok: boolean; message: string } | null>(null);
	let geminiConnected = $state(false);

	// Step 9: Live AI preview on Overview
	let loadingAiPreview = $state(false);
	let aiPreview = $state<{ summary: string; tips: string[] } | null>(null);
	let aiPreviewError = $state<string | null>(null);

	onMount(() => {
		if (!userName && data.user.userName) {
			userName = data.user.userName;
		}
		if (page.data.avatar) {
			selectedAvatar = normalizeAvatar(page.data.avatar);
		}
		if (data.catalogBooks.length === 0) {
			bookMode = 'custom';
		}
		const savedKey = getStoredGeminiKey();
		if (savedKey) {
			geminiKeyInput = savedKey;
			geminiConnected = true;
		}
		try {
			const detected = Intl.DateTimeFormat().resolvedOptions().timeZone;
			if (detected) timezone = detected;
		} catch {
			// keep default Asia/Jakarta
		}
	});

	let progressPercent = $derived(Math.round((step / TOTAL_STEPS) * 100));

	let mascotMood = $derived.by<MascotMood>(() => {
		if (step === 1) return 'waving';
		if (step === 2) return selectedAvatar === 'initials' ? 'excited' : selectedAvatar;
		if (step === 3) return 'thinking';
		if (step === 4) return 'excited';
		if (step === 5) return 'thinking';
		if (step === 6) return 'focus';
		if (step === 7) return selectedBooks.length > 0 ? 'excited' : 'reading';
		if (step === 8) return geminiConnected ? 'cheering' : 'excited';
		return 'cheering';
	});

	let kutuPrompt = $derived.by(() => {
		switch (step) {
			case 1:
				return t(lang, 'Halo! Kutu panggil kamu siapa?', 'Hi there! What should Kutu call you?');
			case 2:
				return t(
					lang,
					'Pilih foto profil Kutumu! Bisa diganti kapan saja di Pengaturan.',
					'Pick your Kutu profile picture! You can change it anytime in Settings.'
				);
			case 3:
				return t(
					lang,
					'Biasanya kamu nyaman baca berapa buku sekaligus?',
					'How many books do you like reading at the same time?'
				);
			case 4:
				return t(
					lang,
					`Di ${data.currentYear}, target bacamu seberapa rutin?`,
					`What pace feels realistic for your ${data.currentYear} reading goal?`
				);
			case 5:
				return t(
					lang,
					'Hari apa saja kamu biasanya sempat membaca?',
					'Which days of the week can you usually make time to read?'
				);
			case 6:
				return t(
					lang,
					'Sekali duduk, biasanya kuat baca berapa halaman?',
					'About how many pages feel comfortable in one reading day?'
				);
			case 7:
				return t(
					lang,
					'Buku apa saja yang sedang kamu baca atau punya di rak? Boleh pilih lebih dari satu!',
					'Which books are you reading or keeping on your shelf? Feel free to pick more than one!'
				);
			case 8:
				return t(
					lang,
					'Mau aktifkan Kutu AI? Gratis pakai Gemini API Key pribadimu, boleh dilewati dulu.',
					'Want to enable Kutu AI? Free with your own Gemini API key, totally optional.'
				);
			default:
				return t(
					lang,
					'Cek dulu ringkasan sistem & rencana bacamu sebelum kita mulai!',
					'Review what Kutubuku and Kutu AI will set up for you before we begin!'
				);
		}
	});

	let concurrentOptions = $derived([
		{
			count: 1,
			title: t(lang, '1 buku', '1 book'),
			desc: t(lang, 'Fokus satu sampai halaman terakhir', 'Laser-focus on one book at a time')
		},
		{
			count: 2,
			title: t(lang, '2 buku', '2 books'),
			desc: t(lang, 'Selang-seling fiksi & non-fiksi', 'Alternate fiction & non-fiction')
		},
		{
			count: 3,
			title: t(lang, '3 buku', '3 books'),
			desc: t(lang, 'Fleksibel sesuai mood tanpa menumpuk', 'Flexible by mood without hoarding'),
			badge: t(lang, 'Disarankan', 'Recommended')
		},
		{
			count: 5,
			title: t(lang, '5 buku', '5 books'),
			desc: t(lang, 'Untuk pembaca paralel yang aktif', 'For active parallel readers')
		}
	]);

	let goalPresets = $derived([
		{
			label: t(lang, 'Santai', 'Casual'),
			books: 6,
			pages: 1800,
			desc: t(lang, '1 buku tiap 2 bulan · ~1.800 hlm', '1 book every 2 months · ~1,800 pages')
		},
		{
			label: t(lang, 'Stabil', 'Steady'),
			books: 12,
			pages: 3600,
			desc: t(lang, '1 buku tiap bulan · ~3.600 hlm', '1 book a month · ~3,600 pages'),
			badge: t(lang, 'Populer', 'Popular')
		},
		{
			label: t(lang, 'Kutu Buku', 'Bookworm'),
			books: 24,
			pages: 7200,
			desc: t(lang, '2 buku tiap bulan · ~7.200 hlm', '2 books a month · ~7,200 pages')
		}
	]);

	let weekDayOptions = $derived([
		{ day: 1, short: t(lang, 'Sen', 'Mon') },
		{ day: 2, short: t(lang, 'Sel', 'Tue') },
		{ day: 3, short: t(lang, 'Rab', 'Wed') },
		{ day: 4, short: t(lang, 'Kam', 'Thu') },
		{ day: 5, short: t(lang, 'Jum', 'Fri') },
		{ day: 6, short: t(lang, 'Sab', 'Sat') },
		{ day: 7, short: t(lang, 'Min', 'Sun') }
	]);

	let paceOptions = $derived([
		{
			pages: 10,
			label: t(lang, '10 halaman', '10 pages'),
			hint: t(lang, '~10 menit · Pemanasan ringan', '~10 min · Light warm-up')
		},
		{
			pages: 20,
			label: t(lang, '20 halaman', '20 pages'),
			hint: t(lang, '~20 menit · Ritme harian ideal', '~20 min · Ideal daily rhythm'),
			badge: t(lang, 'Disarankan', 'Recommended')
		},
		{
			pages: 30,
			label: t(lang, '30 halaman', '30 pages'),
			hint: t(lang, '~30 menit · Progres cepat', '~30 min · Steady momentum')
		},
		{
			pages: 50,
			label: t(lang, '50 halaman', '50 pages'),
			hint: t(lang, '~45 menit · Sesi mendalam', '~45 min · Deep reading session')
		}
	]);

	let filteredCatalog = $derived.by(() => {
		const q = catalogQuery.trim().toLowerCase();
		if (!q) return data.catalogBooks.slice(0, 12);
		return data.catalogBooks
			.filter(
				(b) =>
					b.title.toLowerCase().includes(q) ||
					b.author.toLowerCase().includes(q) ||
					b.genre.toLowerCase().includes(q)
			)
			.slice(0, 12);
	});

	let selectedCatalogIds = $derived(
		new Set(selectedBooks.filter((b) => b.mode === 'catalog' && b.bookId).map((b) => b.bookId!))
	);

	let activeReadingBooks = $derived(selectedBooks.slice(0, maxConcurrentBooks));
	let plannedBooks = $derived(selectedBooks.slice(maxConcurrentBooks));

	let selectedBooksJson = $derived(
		JSON.stringify(
			selectedBooks.map((b) => ({
				mode: b.mode,
				bookId: b.bookId,
				title: b.title,
				author: b.author,
				genre: b.genre,
				totalPages: b.totalPages,
				currentPage: b.currentPage
			}))
		)
	);

	// Exact same round-robin day rotation used by onboarding/+page.server.ts
	let scheduledPreview = $derived.by(() => {
		const count = activeReadingBooks.length;
		if (count === 0) return [];
		const sortedDays =
			preferredDays.length > 0
				? [...new Set(preferredDays)].sort((a, b) => a - b)
				: [1, 2, 3, 4, 5, 6, 7];

		return activeReadingBooks.map((book, i) => {
			let assignedDays: number[];
			if (count === 1) {
				assignedDays = sortedDays;
			} else if (count <= sortedDays.length) {
				assignedDays = sortedDays.filter((_, dayIdx) => dayIdx % count === i);
			} else {
				assignedDays = [sortedDays[i % sortedDays.length]];
			}
			if (assignedDays.length === 0) {
				assignedDays = [sortedDays[0]];
			}

			const startPage = Math.max(0, Math.min(book.currentPage, Math.max(0, book.totalPages - 1)));
			const remaining = Math.max(1, book.totalPages - startPage);
			const sessionsNeeded = Math.ceil(remaining / Math.max(1, dailyPagesTarget));

			const cursor = new Date();
			let matched = 0;
			let finishDate = new Date(cursor);

			for (let d = 0; d < 3650 && matched < sessionsNeeded; d++) {
				const isoDay = cursor.getDay() === 0 ? 7 : cursor.getDay();
				if (assignedDays.includes(isoDay)) {
					matched++;
					finishDate = new Date(cursor);
				}
				cursor.setDate(cursor.getDate() + 1);
			}

			return {
				book,
				assignedDays,
				remaining,
				sessionsNeeded,
				formattedDate: finishDate.toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US', {
					day: 'numeric',
					month: 'short',
					year: 'numeric'
				})
			};
		});
	});

	let hasPendingBookInput = $derived(
		selectedBooks.length > 0 || (bookMode === 'custom' && customTitle.trim().length > 0)
	);

	let canProceed = $derived.by(() => {
		if (step === 1) return userName.trim().length >= 2;
		if (step === 4) return targetBooks >= 1 && targetPages >= 100;
		if (step === 5) return preferredDays.length >= 1;
		return true;
	});

	function dayShortLabel(day: number): string {
		return weekDayOptions.find((o) => o.day === day)?.short ?? String(day);
	}

	function toggleCatalogBook(item: (typeof data.catalogBooks)[number]) {
		const key = `cat:${item.bookId}`;
		if (selectedBooks.some((b) => b.key === key)) {
			selectedBooks = selectedBooks.filter((b) => b.key !== key);
			return;
		}
		if (selectedBooks.length >= MAX_ONBOARDING_BOOKS) return;
		selectedBooks = [
			...selectedBooks,
			{
				key,
				mode: 'catalog',
				bookId: item.bookId,
				title: item.title,
				author: item.author,
				genre: item.genre,
				totalPages: Math.max(1, item.pageCount),
				currentPage: 0
			}
		];
	}

	function addCustomBook() {
		const trimmedTitle = customTitle.trim();
		if (!trimmedTitle || selectedBooks.length >= MAX_ONBOARDING_BOOKS) return;
		const parsedPages = Math.round(Number(customPages) || 250);
		const safePages = Math.max(1, Math.min(50_000, parsedPages));
		const parsedCurrent = Math.round(Number(customCurrentPage) || 0);
		const safeCurrent = Math.max(0, Math.min(parsedCurrent, Math.max(0, safePages - 1)));

		selectedBooks = [
			...selectedBooks,
			{
				key: `cus:${customSeq}`,
				mode: 'custom',
				title: trimmedTitle,
				author: customAuthor.trim(),
				genre: customGenre.trim() || 'General',
				totalPages: safePages,
				currentPage: safeCurrent
			}
		];
		customSeq += 1;
		customTitle = '';
		customAuthor = '';
		customGenre = '';
		customPages = '250';
		customCurrentPage = '0';
	}

	function removeSelectedBook(key: string) {
		selectedBooks = selectedBooks.filter((b) => b.key !== key);
	}

	function updateBookCurrentPage(key: string, rawValue: string) {
		const parsed = Math.round(Number(rawValue) || 0);
		selectedBooks = selectedBooks.map((b) => {
			if (b.key !== key) return b;
			const clamped = Math.max(0, Math.min(parsed, Math.max(0, b.totalPages - 1)));
			return { ...b, currentPage: clamped };
		});
	}

	async function handleTestAndSaveGeminiKey() {
		const trimmed = geminiKeyInput.trim();
		if (!trimmed) {
			clearStoredGeminiKey();
			geminiConnected = false;
			geminiStatus = null;
			return;
		}
		testingGemini = true;
		geminiStatus = null;
		try {
			const res = await testGeminiKey(trimmed, lang);
			geminiStatus = { ok: res.ok, message: res.message };
			if (res.ok) {
				saveStoredGeminiKey(trimmed);
				geminiConnected = true;
			} else {
				geminiConnected = false;
			}
		} finally {
			testingGemini = false;
		}
	}

	function handleRemoveGeminiKey() {
		clearStoredGeminiKey();
		geminiKeyInput = '';
		geminiConnected = false;
		geminiStatus = null;
		aiPreview = null;
		aiPreviewError = null;
	}

	async function handlePreviewAiAdvice() {
		const key = getStoredGeminiKey() || geminiKeyInput.trim();
		if (!key || scheduledPreview.length === 0 || loadingAiPreview) return;
		loadingAiPreview = true;
		aiPreviewError = null;
		try {
			const res = await generateScheduleAdvice({
				apiKey: key,
				books: scheduledPreview.map((s) => ({
					title: s.book.title,
					remainingPages: s.remaining,
					targetPagesPerDay: dailyPagesTarget,
					daysPerWeek: s.assignedDays.length,
					targetFinishDate: s.formattedDate
				})),
				lang
			});
			if (!res.ok) {
				aiPreviewError = res.error ?? t(lang, 'Gagal memuat pratinjau Kutu AI.', 'Failed to load Kutu AI preview.');
				return;
			}
			aiPreview = { summary: res.summary, tips: res.tips };
		} finally {
			loadingAiPreview = false;
		}
	}

	function nextStep() {
		if (!canProceed || step >= TOTAL_STEPS) return;
		if (step === 7 && bookMode === 'custom' && customTitle.trim().length > 0) {
			addCustomBook();
		}
		if (step === 8) {
			const trimmed = geminiKeyInput.trim();
			if (trimmed.length >= 20) {
				saveStoredGeminiKey(trimmed);
				geminiConnected = true;
			} else if (!trimmed) {
				clearStoredGeminiKey();
				geminiConnected = false;
			}
		}
		direction = 1;
		step += 1;
	}

	function prevStep() {
		if (step <= 1) return;
		direction = -1;
		step -= 1;
	}

	function toggleDay(day: number) {
		if (preferredDays.includes(day)) {
			if (preferredDays.length <= 1) return;
			preferredDays = preferredDays.filter((d) => d !== day);
		} else {
			preferredDays = [...preferredDays, day].sort((a, b) => a - b);
		}
	}

	function skipBooksStep() {
		selectedBooks = [];
		customTitle = '';
		customAuthor = '';
		customGenre = '';
		customPages = '250';
		customCurrentPage = '0';
		direction = 1;
		step = 8;
	}
</script>

<svelte:head>
	<title>{t(lang, 'Mulai | Kutubuku', 'Get Started | Kutubuku')}</title>
</svelte:head>

<LoadingOverlay
	active={submitting}
	{lang}
	message={t(lang, 'Menyiapkan rak & rotasi jadwal bacamu...', 'Setting up your shelf & reading rotation...')}
/>

<div class="space-y-4">
	<!-- Top Progress Header (Harmonized Scale) -->
	<div class="flex items-center gap-3">
		{#if step > 1}
			<button
				type="button"
				onclick={prevStep}
				aria-label={t(lang, 'Langkah sebelumnya', 'Previous step')}
				class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-200 bg-white text-zinc-600 transition hover:bg-zinc-50 hover:text-zinc-900"
			>
				<Icon name="arrow-left" class="h-4 w-4" />
			</button>
		{:else}
			<img src="/brand/logo-mark-teal.svg" alt="Kutubuku" class="h-8 w-8 shrink-0" />
		{/if}

		<div class="h-2.5 flex-1 overflow-hidden rounded-full bg-zinc-200/90">
			<div
				class="h-full rounded-full transition-all duration-300 ease-out {step === 8
					? 'bg-gradient-to-r from-blue-600 to-sky-500'
					: 'bg-gradient-to-r from-teal-600 to-emerald-500'}"
				style="width: {progressPercent}%"
			></div>
		</div>

		<span class="shrink-0 text-[11px] font-extrabold text-zinc-400 tabular-nums">
			{step}/{TOTAL_STEPS}
		</span>
	</div>

	<!-- Kutu + Friendly Speech Bubble (Consistent App Scale) -->
	{#if step === TOTAL_STEPS}
		<div class="flex flex-col items-center gap-2 pt-0.5 text-center">
			<Mascot mood={mascotMood} size="md" label="Kutu" />
			<div class="relative w-full rounded-2xl border border-zinc-200/90 bg-white px-4 py-3 shadow-2xs">
				<div
					class="absolute -top-1.5 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-t border-l border-zinc-200/90 bg-white"
					aria-hidden="true"
				></div>
				<p class="relative text-sm font-extrabold leading-snug text-zinc-900">
					{kutuPrompt}
				</p>
			</div>
		</div>
	{:else}
		<div class="flex items-center gap-3 pt-0.5">
			<div class="shrink-0">
				<Mascot mood={mascotMood} size="sm" class="w-20 sm:w-24" label="Kutu" />
			</div>
			<div
				class="relative flex-1 rounded-2xl border px-4 py-3 shadow-2xs {step === 8
					? 'border-ai-muted bg-ai-subtle'
					: 'border-zinc-200/90 bg-white'}"
			>
				<div
					class="absolute top-1/2 -left-1.5 h-3 w-3 -translate-y-1/2 rotate-45 border-b border-l {step === 8
						? 'border-ai-muted bg-ai-subtle'
						: 'border-zinc-200/90 bg-white'}"
					aria-hidden="true"
				></div>
				<p class="relative text-sm font-extrabold leading-snug {step === 8 ? 'text-ai-text' : 'text-zinc-900'}">
					{kutuPrompt}
				</p>
			</div>
		</div>
	{/if}

	<!-- Single Native Form (Submits All Steps Cleanly on Step 9) -->
	<form
		method="POST"
		action="?/complete"
		onsubmit={(e) => {
			if (step < TOTAL_STEPS) {
				e.preventDefault();
				return;
			}
			submitting = true;
		}}
		class="relative rounded-3xl border bg-white p-5 shadow-xs sm:p-6 {step === 8
			? 'border-ai-muted'
			: 'border-zinc-200/90'}"
	>
		<!-- Always-present hidden form values across all steps -->
		<input type="hidden" name="userName" value={userName} />
		<input type="hidden" name="avatar" value={selectedAvatar} />
		<input type="hidden" name="timezone" value={timezone} />
		<input type="hidden" name="maxConcurrentBooks" value={maxConcurrentBooks} />
		<input type="hidden" name="targetBooks" value={targetBooks} />
		<input type="hidden" name="targetPages" value={targetPages} />
		<input type="hidden" name="preferredDays" value={preferredDays.join(',')} />
		<input type="hidden" name="dailyPagesTarget" value={dailyPagesTarget} />
		<input type="hidden" name="selectedBooksJson" value={selectedBooksJson} />

		{#if form?.error}
			<div class="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
				<Icon name="alert-triangle" class="h-4 w-4 shrink-0" />
				<span>{form.error}</span>
			</div>
		{/if}

		{#key step}
			<div in:fly={{ x: direction * 20, duration: 190 }} class="space-y-4">
				<!-- STEP 1: NAME -->
				{#if step === 1}
					<div class="space-y-3">
						<label class="block space-y-1.5">
							<span class="text-xs font-extrabold text-zinc-500 uppercase tracking-wider">
								{t(lang, 'Nama Panggilan', 'Display Name')}
							</span>
							<input
								type="text"
								bind:value={userName}
								required
								minlength="2"
								maxlength="100"
								placeholder={t(lang, 'Ketik namamu...', 'Type your name...')}
								onkeydown={(e) => {
									if (e.key === 'Enter') {
										e.preventDefault();
										nextStep();
									}
								}}
								class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-4 py-3 text-sm font-extrabold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
							/>
						</label>

						<div class="flex items-center justify-between rounded-xl border border-zinc-200/80 bg-zinc-50 px-3.5 py-2.5 text-xs font-semibold text-zinc-500">
							<span class="inline-flex items-center gap-1.5">
								<Icon name="globe" class="h-3.5 w-3.5 text-accent" />
								{t(lang, 'Zona waktu otomatis', 'Auto-detected timezone')}
							</span>
							<span class="font-extrabold text-zinc-800">{timezone}</span>
						</div>
					</div>

				<!-- STEP 2: PROFILE PICTURE (ALL KUTU SVGs + INITIALS) -->
				{:else if step === 2}
					<div class="space-y-3.5">
						<div class="flex items-center gap-3 rounded-2xl border border-zinc-200/80 bg-zinc-50/70 p-3">
							<UserAvatar avatar={selectedAvatar} userName={userName || 'KB'} size="md" />
							<div class="min-w-0">
								<div class="truncate text-sm font-black text-zinc-900">
									{userName.trim() || t(lang, 'Pembaca Kutubuku', 'Kutubuku Reader')}
								</div>
								<div class="text-xs font-semibold text-zinc-500">
									{t(lang, 'Pratinjau foto profilmu', 'Your profile picture preview')}
								</div>
							</div>
						</div>

						<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
							{#each AVATAR_OPTIONS as opt (opt.id)}
								{@const picked = selectedAvatar === opt.id}
								<button
									type="button"
									onclick={() => (selectedAvatar = opt.id)}
									class="relative flex flex-col items-center gap-1.5 rounded-2xl border-2 p-2.5 text-center transition {picked
										? 'border-accent bg-accent-subtle text-accent-text shadow-2xs'
										: 'border-zinc-200 bg-white text-zinc-700 hover:border-zinc-300 hover:bg-zinc-50'}"
								>
									{#if picked}
										<span class="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-accent text-white">
											<Icon name="check" class="h-2.5 w-2.5" strokeWidth={3} />
										</span>
									{/if}
									<UserAvatar avatar={opt.id} userName={userName || 'KB'} size="sm" />
									<span class="text-[11px] font-extrabold leading-tight">
										{lang === 'id' ? opt.labelId : opt.labelEn}
									</span>
								</button>
							{/each}
						</div>
					</div>

				<!-- STEP 3: CONCURRENT BOOKS -->
				{:else if step === 3}
					<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
						{#each concurrentOptions as opt (opt.count)}
							{@const selected = maxConcurrentBooks === opt.count}
							<button
								type="button"
								onclick={() => (maxConcurrentBooks = opt.count)}
								class="flex w-full items-start justify-between gap-2.5 rounded-2xl border-2 p-3.5 text-left transition-all {selected
									? 'border-accent bg-accent-subtle text-accent-text shadow-2xs'
									: 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50'}"
							>
								<div class="min-w-0">
									<div class="flex flex-wrap items-center gap-1.5">
										<span class="text-sm font-black">{opt.title}</span>
										{#if opt.badge}
											<span class="rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-extrabold text-white">
												{opt.badge}
											</span>
										{/if}
									</div>
									<p class="mt-0.5 text-xs font-medium leading-relaxed opacity-75">{opt.desc}</p>
								</div>
								<span
									class="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 {selected
										? 'border-accent bg-accent text-white'
										: 'border-zinc-300 bg-white'}"
								>
									{#if selected}
										<Icon name="check" class="h-3 w-3" strokeWidth={2.8} />
									{/if}
								</span>
							</button>
						{/each}
					</div>

				<!-- STEP 4: ANNUAL GOAL -->
				{:else if step === 4}
					<div class="space-y-2.5">
						{#each goalPresets as preset (preset.books)}
							{@const selected = targetBooks === preset.books && !showCustomGoal}
							<button
								type="button"
								onclick={() => {
									targetBooks = preset.books;
									targetPages = preset.pages;
									showCustomGoal = false;
								}}
								class="flex w-full items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3 text-left transition-all {selected
									? 'border-accent bg-accent-subtle text-accent-text shadow-2xs'
									: 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50'}"
							>
								<div class="min-w-0">
									<div class="flex flex-wrap items-center gap-1.5">
										<span class="text-sm font-black">{preset.label}</span>
										<span class="text-xs font-extrabold opacity-80">· {preset.books} {t(lang, 'buku', 'books')}</span>
										{#if preset.badge}
											<span class="rounded-md bg-reward px-1.5 py-0.5 text-[10px] font-extrabold text-white">
												{preset.badge}
											</span>
										{/if}
									</div>
									<p class="mt-0.5 text-xs font-medium opacity-75">{preset.desc}</p>
								</div>
								<span
									class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 {selected
										? 'border-accent bg-accent text-white'
										: 'border-zinc-300 bg-white'}"
								>
									{#if selected}
										<Icon name="check" class="h-3 w-3" strokeWidth={2.8} />
									{/if}
								</span>
							</button>
						{/each}

						<button
							type="button"
							onclick={() => (showCustomGoal = !showCustomGoal)}
							class="w-full py-1 text-center text-xs font-extrabold text-accent hover:underline"
						>
							{showCustomGoal
								? t(lang, 'Sembunyikan angka manual', 'Hide custom numbers')
								: t(lang, 'Atau sesuaikan angka sendiri', 'Or set custom numbers')}
						</button>

						{#if showCustomGoal}
							<div class="grid grid-cols-2 gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5">
								<label class="block space-y-1">
									<span class="text-[11px] font-extrabold text-zinc-600">{t(lang, 'Buku / tahun', 'Books / year')}</span>
									<input
										type="number"
										min="1"
										max="365"
										bind:value={targetBooks}
										class="w-full rounded-xl border-2 border-zinc-200 bg-white px-3 py-2 text-sm font-bold text-zinc-900 focus:border-accent focus:outline-none"
									/>
								</label>
								<label class="block space-y-1">
									<span class="text-[11px] font-extrabold text-zinc-600">{t(lang, 'Halaman / tahun', 'Pages / year')}</span>
									<input
										type="number"
										min="100"
										step="1"
										bind:value={targetPages}
										class="w-full rounded-xl border-2 border-zinc-200 bg-white px-3 py-2 text-sm font-bold text-zinc-900 focus:border-accent focus:outline-none"
									/>
								</label>
							</div>
							{#if targetBooks < 1 || targetPages < 100}
								<p class="text-[11px] font-bold text-amber-700">
									{t(lang, 'Minimal 1 buku dan 100 halaman per tahun.', 'Minimum 1 book and 100 pages per year.')}
								</p>
							{/if}
						{/if}
					</div>

				<!-- STEP 5: PREFERRED READING DAYS -->
				{:else if step === 5}
					<div class="space-y-4">
						<div class="flex flex-wrap gap-2">
							<button
								type="button"
								onclick={() => (preferredDays = [1, 2, 3, 4, 5, 6, 7])}
								class="rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold transition {preferredDays.length === 7
									? 'border-accent bg-accent-subtle text-accent-text'
									: 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'}"
							>
								{t(lang, 'Setiap Hari', 'Every Day')}
							</button>
							<button
								type="button"
								onclick={() => (preferredDays = [1, 2, 3, 4, 5])}
								class="rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold transition {preferredDays.join(',') === '1,2,3,4,5'
									? 'border-accent bg-accent-subtle text-accent-text'
									: 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'}"
							>
								{t(lang, 'Hari Kerja', 'Weekdays')}
							</button>
							<button
								type="button"
								onclick={() => (preferredDays = [6, 7])}
								class="rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold transition {preferredDays.join(',') === '6,7'
									? 'border-accent bg-accent-subtle text-accent-text'
									: 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'}"
							>
								{t(lang, 'Akhir Pekan', 'Weekends')}
							</button>
						</div>

						<div class="grid grid-cols-7 gap-1.5">
							{#each weekDayOptions as opt (opt.day)}
								{@const active = preferredDays.includes(opt.day)}
								<button
									type="button"
									onclick={() => toggleDay(opt.day)}
									class="flex flex-col items-center justify-center rounded-xl border-2 py-3 text-xs font-extrabold transition-all {active
										? 'border-accent bg-accent text-white shadow-2xs'
										: 'border-zinc-200 bg-zinc-50 text-zinc-500 hover:border-zinc-300'}"
								>
									<span>{opt.short}</span>
								</button>
							{/each}
						</div>

						<p class="text-center text-xs font-semibold text-zinc-500">
							{t(
								lang,
								`Kamu memilih ${preferredDays.length} hari baca per minggu.`,
								`You picked ${preferredDays.length} reading day${preferredDays.length === 1 ? '' : 's'} per week.`
							)}
						</p>
					</div>

				<!-- STEP 6: DAILY PACE -->
				{:else if step === 6}
					<div class="space-y-3">
						<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
							{#each paceOptions as opt (opt.pages)}
								{@const selected = dailyPagesTarget === opt.pages}
								<button
									type="button"
									onclick={() => (dailyPagesTarget = opt.pages)}
									class="flex w-full items-start justify-between gap-2.5 rounded-2xl border-2 p-3.5 text-left transition-all {selected
										? 'border-accent bg-accent-subtle text-accent-text shadow-2xs'
										: 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50'}"
								>
									<div class="min-w-0">
										<div class="flex flex-wrap items-center gap-1.5">
											<span class="text-sm font-black">{opt.label}</span>
											{#if opt.badge}
												<span class="rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-extrabold text-white">
													{opt.badge}
												</span>
											{/if}
										</div>
										<p class="mt-0.5 text-xs font-medium leading-relaxed opacity-75">{opt.hint}</p>
									</div>
									<span
										class="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 {selected
											? 'border-accent bg-accent text-white'
											: 'border-zinc-300 bg-white'}"
									>
										{#if selected}
											<Icon name="check" class="h-3 w-3" strokeWidth={2.8} />
										{/if}
									</span>
								</button>
							{/each}
						</div>

						<div class="rounded-xl bg-zinc-50 px-3.5 py-2 text-center text-xs font-bold text-zinc-500">
							{t(
								lang,
								`Estimasi mingguan: ~${dailyPagesTarget * preferredDays.length} halaman / minggu`,
								`Weekly estimate: ~${dailyPagesTarget * preferredDays.length} pages / week`
							)}
						</div>
					</div>

				<!-- STEP 7: MULTI-BOOK STARTER SHELF BUILDER -->
				{:else if step === 7}
					<div class="space-y-3.5">
						{#if selectedBooks.length > 0}
							<div class="rounded-2xl border border-teal-200 bg-teal-50/50 p-3 space-y-2.5">
								<div class="flex flex-wrap items-center justify-between gap-2">
									<span class="inline-flex items-center gap-1.5 text-xs font-extrabold text-teal-900">
										<Icon name="library" class="h-3.5 w-3.5 text-accent" />
										{t(
											lang,
											`Rak Awalmu (${selectedBooks.length} buku)`,
											`Your Starter Shelf (${selectedBooks.length} ${selectedBooks.length === 1 ? 'book' : 'books'})`
										)}
									</span>
									<span class="text-[11px] font-bold text-teal-700">
										{t(
											lang,
											`${activeReadingBooks.length} dijadwalkan · ${plannedBooks.length} rencana`,
											`${activeReadingBooks.length} scheduled · ${plannedBooks.length} planned`
										)}
									</span>
								</div>

								<div class="space-y-2 max-h-48 overflow-y-auto pr-0.5">
									{#each selectedBooks as book, idx (book.key)}
										{@const isReading = idx < maxConcurrentBooks}
										<div class="flex items-center gap-2.5 rounded-xl border border-zinc-200/90 bg-white p-2 shadow-2xs">
											<BookCover title={book.title} author={book.author} genre={book.genre} size="sm" />
											<div class="min-w-0 flex-1">
												<div class="flex flex-wrap items-center gap-1.5">
													<span class="truncate text-xs font-extrabold text-zinc-900">{book.title}</span>
													<span
														class="shrink-0 rounded-full px-1.5 py-0.5 text-[10px] font-extrabold {isReading
															? 'bg-emerald-100 text-emerald-800'
															: 'bg-amber-100 text-amber-800'}"
													>
														{isReading
															? t(lang, 'Sedang Dibaca', 'Reading')
															: t(lang, 'Rencana', 'Planned')}
													</span>
												</div>
												<div class="truncate text-[11px] font-semibold text-zinc-500">
													{book.author || t(lang, 'Penulis belum diisi', 'Author not set')} · {book.totalPages} {t(lang, 'hlm', 'p')}
												</div>
											</div>

											<label class="flex shrink-0 flex-col items-end gap-0.5">
												<span class="text-[9px] font-extrabold tracking-wide text-zinc-400 uppercase">
													{t(lang, 'Hlm', 'Pg')}
												</span>
												<input
													type="number"
													min="0"
													max={Math.max(0, book.totalPages - 1)}
													value={book.currentPage}
													oninput={(e) => updateBookCurrentPage(book.key, e.currentTarget.value)}
													aria-label={t(lang, `Halaman saat ini untuk ${book.title}`, `Current page for ${book.title}`)}
													class="w-14 rounded-lg border border-zinc-200 bg-zinc-50 px-2 py-1 text-center text-xs font-extrabold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
												/>
											</label>

											<button
												type="button"
												onclick={() => removeSelectedBook(book.key)}
												aria-label={t(lang, `Hapus ${book.title}`, `Remove ${book.title}`)}
												class="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-red-50 hover:text-red-600"
											>
												<Icon name="x" class="h-3.5 w-3.5" />
											</button>
										</div>
									{/each}
								</div>
							</div>
						{/if}

						{#if data.catalogBooks.length > 0}
							<div class="grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-100 p-1 text-xs font-extrabold">
								<button
									type="button"
									onclick={() => (bookMode = 'catalog')}
									class="rounded-lg py-2 transition {bookMode === 'catalog'
										? 'bg-white text-zinc-900 shadow-2xs'
										: 'text-zinc-500 hover:text-zinc-700'}"
								>
									{t(lang, 'Pilih dari Katalog', 'Pick from Catalog')}
								</button>
								<button
									type="button"
									onclick={() => (bookMode = 'custom')}
									class="rounded-lg py-2 transition {bookMode === 'custom'
										? 'bg-white text-zinc-900 shadow-2xs'
										: 'text-zinc-500 hover:text-zinc-700'}"
								>
									{t(lang, 'Tambah Buku Sendiri', 'Add My Own Book')}
								</button>
							</div>
						{/if}

						{#if bookMode === 'catalog' && data.catalogBooks.length > 0}
							<div class="relative">
								<span class="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-zinc-400">
									<Icon name="search" class="h-4 w-4" />
								</span>
								<input
									type="search"
									bind:value={catalogQuery}
									placeholder={t(lang, 'Cari buku terverifikasi (klik untuk pilih banyak)...', 'Search verified books (click to select multiple)...')}
									class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 py-2 pr-3 pl-9 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
								/>
							</div>

							<div class="grid max-h-56 grid-cols-1 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2">
								{#if filteredCatalog.length === 0}
									<div class="col-span-full rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 p-4 text-center space-y-1.5">
										<p class="text-xs font-bold text-zinc-500">
											{t(lang, 'Tidak ditemukan di katalog terverifikasi.', 'Not found in verified catalog.')}
										</p>
										<button
											type="button"
											onclick={() => {
												customTitle = catalogQuery.trim();
												bookMode = 'custom';
											}}
											class="inline-flex items-center gap-1 text-xs font-extrabold text-accent hover:underline"
										>
											<span>{t(lang, 'Tambah buku sendiri saja', 'Add your own book instead')}</span>
											<Icon name="arrow-right" class="h-3.5 w-3.5" />
										</button>
									</div>
								{:else}
									{#each filteredCatalog as item (item.bookId)}
										{@const picked = selectedCatalogIds.has(item.bookId)}
										<button
											type="button"
											onclick={() => toggleCatalogBook(item)}
											disabled={!picked && selectedBooks.length >= MAX_ONBOARDING_BOOKS}
											class="flex w-full items-center gap-2.5 rounded-2xl border-2 p-2.5 text-left transition disabled:opacity-45 {picked
												? 'border-accent bg-accent-subtle'
												: 'border-zinc-200 bg-white hover:border-zinc-300'}"
										>
											<BookCover title={item.title} author={item.author} genre={item.genre} size="sm" />
											<div class="min-w-0 flex-1">
												<div class="truncate text-xs font-extrabold text-zinc-900">{item.title}</div>
												<div class="truncate text-[11px] font-semibold text-zinc-500">{item.author}</div>
												<div class="mt-0.5 text-[10px] font-bold text-zinc-400">
													{item.genre} · {item.pageCount} {t(lang, 'hlm', 'p')}
												</div>
											</div>
											<span
												class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 {picked
													? 'border-accent bg-accent text-white'
													: 'border-zinc-300 bg-white'}"
											>
												{#if picked}
													<Icon name="check" class="h-3 w-3" strokeWidth={2.8} />
												{/if}
											</span>
										</button>
									{/each}
								{/if}
							</div>
						{:else}
							<div class="space-y-2.5 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-3.5">
								<input
									type="text"
									bind:value={customTitle}
									placeholder={t(lang, 'Judul buku (mis. Filosofi Teras)', 'Book title (e.g. Atomic Habits)')}
									class="w-full rounded-xl border-2 border-zinc-200 bg-white px-3.5 py-2 text-sm font-semibold text-zinc-900 focus:border-accent focus:outline-none"
								/>
								<div class="grid grid-cols-1 gap-2 sm:grid-cols-3">
									<input
										type="text"
										bind:value={customAuthor}
										placeholder={t(lang, 'Penulis', 'Author')}
										class="w-full rounded-xl border-2 border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:outline-none"
									/>
									<input
										type="number"
										min="1"
										bind:value={customPages}
										placeholder={t(lang, 'Total halaman', 'Total pages')}
										class="w-full rounded-xl border-2 border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:outline-none"
									/>
									<input
										type="number"
										min="0"
										bind:value={customCurrentPage}
										placeholder={t(lang, 'Hlm saat ini (0)', 'Current pg (0)')}
										class="w-full rounded-xl border-2 border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:outline-none"
									/>
								</div>
								<GenreSelect bind:value={customGenre} {genres} {lang} />

								<button
									type="button"
									onclick={addCustomBook}
									disabled={!customTitle.trim() || selectedBooks.length >= MAX_ONBOARDING_BOOKS}
									class="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-accent bg-white px-3.5 py-2 text-xs font-extrabold text-accent transition hover:bg-accent-subtle disabled:opacity-45"
								>
									<Icon name="plus" class="h-3.5 w-3.5" />
									<span>{t(lang, 'Tambahkan ke Rak Awal', 'Add to Starter Shelf')}</span>
								</button>
							</div>
						{/if}
					</div>

				<!-- STEP 8: OPTIONAL KUTU AI (DISTINCT VIOLET/INDIGO AI PALETTE) -->
				{:else if step === 8}
					<div class="space-y-4">
						<div class="rounded-2xl border border-ai-muted bg-ai-subtle p-4 space-y-3">
							<div class="flex flex-wrap items-center justify-between gap-2">
								<span class="inline-flex items-center gap-1.5 text-xs font-extrabold text-ai-text">
									<Icon name="gemini" class="h-4 w-4 text-ai" />
									{t(lang, 'Cara Dapat Gemini API Key Gratis (~1 Menit)', 'How to Get a Free Gemini API Key (~1 Min)')}
								</span>
								<a
									href={GEMINI_STUDIO_URL}
									target="_blank"
									rel="noopener noreferrer"
									class="inline-flex items-center gap-1 rounded-lg bg-ai px-2.5 py-1 text-[11px] font-extrabold text-white transition hover:bg-ai-hover"
								>
									<span>{t(lang, 'Buka Google AI Studio', 'Open Google AI Studio')}</span>
									<Icon name="arrow-right" class="h-3 w-3" />
								</a>
							</div>

							<ol class="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs">
								<li class="rounded-xl border border-ai-muted bg-white p-3 space-y-1">
									<span class="inline-flex h-5 w-5 items-center justify-center rounded-full bg-ai-subtle text-[11px] font-black text-ai">1</span>
									<p class="font-extrabold text-zinc-900">{t(lang, 'Masuk AI Studio', 'Open AI Studio')}</p>
									<p class="text-[11px] font-medium text-zinc-500">
										{t(lang, 'Login pakai akun Google biasa (gratis, tanpa kartu kredit).', 'Sign in with any Google account (free, no card needed).')}
									</p>
								</li>
								<li class="rounded-xl border border-ai-muted bg-white p-3 space-y-1">
									<span class="inline-flex h-5 w-5 items-center justify-center rounded-full bg-ai-subtle text-[11px] font-black text-ai">2</span>
									<p class="font-extrabold text-zinc-900">{t(lang, 'Buat API Key', 'Create API Key')}</p>
									<p class="text-[11px] font-medium text-zinc-500">
										{t(lang, 'Klik "Create API key" lalu salin kode yang diawali AIza...', 'Click "Create API key" and copy the code starting with AIza...')}
									</p>
								</li>
								<li class="rounded-xl border border-ai-muted bg-white p-3 space-y-1">
									<span class="inline-flex h-5 w-5 items-center justify-center rounded-full bg-ai-subtle text-[11px] font-black text-ai">3</span>
									<p class="font-extrabold text-zinc-900">{t(lang, 'Tempel & Tes', 'Paste & Test')}</p>
									<p class="text-[11px] font-medium text-zinc-500">
										{t(lang, 'Aktifkan saran jadwal AI & tanggapan catatan baca.', 'Unlock AI schedule coaching & reading reflections.')}
									</p>
								</li>
							</ol>
							<!-- Optional tutorial media slot: drop /tutorials/gemini-guide.png or .mp4 into static/tutorials/ and render here -->
						</div>

						<div class="space-y-2.5">
							<label for="onboarding-gemini-key" class="flex items-center justify-between text-xs font-extrabold text-zinc-700">
								<span>{t(lang, 'Google Gemini API Key (Opsional)', 'Google Gemini API Key (Optional)')}</span>
								{#if geminiConnected}
									<span class="inline-flex items-center gap-1 rounded-md bg-ai-subtle px-2 py-0.5 text-[10px] font-extrabold text-ai">
										<Icon name="check" class="h-3 w-3" strokeWidth={2.8} />
										{t(lang, 'Kutu AI Aktif', 'Kutu AI Active')}
									</span>
								{/if}
							</label>

							<div class="flex gap-2">
								<input
									id="onboarding-gemini-key"
									type={showGeminiKey ? 'text' : 'password'}
									autocomplete="off"
									spellcheck="false"
									bind:value={geminiKeyInput}
									oninput={() => {
										geminiStatus = null;
										geminiConnected = false;
									}}
									placeholder="AIzaSy..."
									class="min-w-0 flex-1 rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-xs font-mono font-semibold text-zinc-900 focus:border-ai focus:bg-white focus:outline-none"
								/>
								<button
									type="button"
									onclick={() => (showGeminiKey = !showGeminiKey)}
									class="shrink-0 rounded-xl border-2 border-zinc-200 bg-white px-3 text-xs font-extrabold text-zinc-600 hover:bg-zinc-50"
								>
									{showGeminiKey ? t(lang, 'Sembunyikan', 'Hide') : t(lang, 'Lihat', 'Show')}
								</button>
							</div>

							<div class="flex flex-wrap items-center gap-2">
								<button
									type="button"
									disabled={testingGemini || geminiKeyInput.trim().length < 10}
									onclick={handleTestAndSaveGeminiKey}
									class="inline-flex items-center gap-1.5 rounded-xl border-2 border-ai bg-ai-subtle px-3.5 py-2 text-xs font-extrabold text-ai-text transition hover:bg-ai-muted/60 disabled:opacity-45"
								>
									<Icon name="gemini" class="h-3.5 w-3.5 text-ai" />
									<span>
										{testingGemini
											? t(lang, 'Menguji koneksi...', 'Testing key...')
											: t(lang, 'Tes & Simpan Key', 'Test & Save Key')}
									</span>
								</button>

								{#if geminiKeyInput.trim()}
									<button
										type="button"
										onclick={handleRemoveGeminiKey}
										class="inline-flex items-center gap-1 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-bold text-zinc-500 hover:text-red-600"
									>
										<Icon name="trash" class="h-3.5 w-3.5" />
										<span>{t(lang, 'Hapus', 'Clear')}</span>
									</button>
								{/if}
							</div>

							{#if geminiStatus}
								<div
									class="flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold {geminiStatus.ok
										? 'border-ai-muted bg-ai-subtle text-ai-text'
										: 'border-red-200 bg-red-50 text-red-700'}"
								>
									<Icon name={geminiStatus.ok ? 'check-circle' : 'alert-triangle'} class="h-4 w-4 shrink-0" />
									<span>{geminiStatus.message}</span>
								</div>
							{/if}

							<p class="flex items-center gap-1.5 text-[11px] font-semibold text-zinc-400">
								<Icon name="lock" class="h-3.5 w-3.5 shrink-0" />
								<span>
									{t(
										lang,
										'Kunci hanya tersimpan di browser perangkatmu (localStorage) dan tidak disimpan di database.',
										'Your key stays only in this browser (localStorage), never stored in our database.'
									)}
								</span>
							</p>
						</div>
					</div>

				<!-- STEP 9: SYSTEM & KUTU AI OVERVIEW BEFORE CONFIRMING -->
				{:else}
					<div class="relative space-y-4">
						<ConfettiBurst active={true} />

						<!-- Profile & Goal Header -->
						<div class="flex items-center gap-3 rounded-2xl border border-zinc-200/90 bg-zinc-50 p-3.5">
							<UserAvatar avatar={selectedAvatar} userName={userName || 'KB'} size="md" />
							<div class="min-w-0 flex-1">
								<div class="truncate text-sm font-black text-zinc-900">
									{userName.trim()}
								</div>
								<div class="text-xs font-semibold text-zinc-500">
									{timezone} · {t(lang, `Target ${targetBooks} buku (${targetPages.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')} hlm)`, `${targetBooks} books (${targetPages.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')} pages) goal`)}
								</div>
							</div>
						</div>

						<!-- What Kutubuku System Will Automatically Build -->
						<div class="rounded-2xl border border-teal-200 bg-teal-50/60 p-4 space-y-3">
							<div class="flex items-center justify-between gap-2">
								<span class="inline-flex items-center gap-1.5 text-xs font-extrabold tracking-wider text-teal-800 uppercase">
									<Icon name="check-circle" class="h-4 w-4 text-accent" />
									{t(lang, 'Yang Akan Disiapkan Sistem Kutubuku', 'What Kutubuku Will Set Up Automatically')}
								</span>
							</div>

							<ul class="space-y-2 text-xs text-zinc-700">
								<li class="flex items-start gap-2 rounded-xl bg-white/90 p-2.5">
									<Icon name="library" class="mt-0.5 h-4 w-4 shrink-0 text-accent" />
									<div>
										<span class="font-extrabold text-zinc-900">{t(lang, 'Rak Buku & Batas Fokus:', 'Starter Shelf & Focus Limit:')}</span>
										{#if selectedBooks.length > 0}
											<span>
												{t(
													lang,
													` ${activeReadingBooks.length} buku langsung masuk "Sedang Dibaca" (batas maks ${maxConcurrentBooks} buku bersamaan)${plannedBooks.length > 0 ? ` dan ${plannedBooks.length} buku masuk antrean "Rencana"` : ''}.`,
													` ${activeReadingBooks.length} book(s) placed in "Reading" (max ${maxConcurrentBooks} concurrent)${plannedBooks.length > 0 ? ` and ${plannedBooks.length} queued as "Planned"` : ''}.`
												)}
											</span>
										{:else}
											<span>
												{t(
													lang,
													` Batas maks ${maxConcurrentBooks} buku bersamaan aktif. Kamu bisa menambahkan buku kapan saja dari Rak Buku.`,
													` Max ${maxConcurrentBooks} concurrent reading slots ready. Add books anytime from Bookshelf.`
												)}
											</span>
										{/if}
									</div>
								</li>

								<li class="flex items-start gap-2 rounded-xl bg-white/90 p-2.5">
									<Icon name="calendar" class="mt-0.5 h-4 w-4 shrink-0 text-accent" />
									<div>
										<span class="font-extrabold text-zinc-900">{t(lang, 'Kalender & Jadwal Baca:', 'Calendar & Reading Schedule:')}</span>
										{#if scheduledPreview.length > 0}
											<span>
												{t(
													lang,
													` Membagi ${preferredDays.length} hari bacamu (${dailyPagesTarget} hlm/sesi) ke Kalender Bulanan di halaman Jadwal mulai hari ini.`,
													` Distributes your ${preferredDays.length} reading days (${dailyPagesTarget} pg/session) onto your Monthly Calendar in Planner starting today.`
												)}
											</span>
										{:else}
											<span>
												{t(
													lang,
													` Preferensi ${dailyPagesTarget} hlm/sesi × ${preferredDays.length} hari/minggu siap dipakai saat kamu menambah buku.`,
													` Your ${dailyPagesTarget} pg/session × ${preferredDays.length} days/week rhythm is saved for when you add books.`
												)}
											</span>
										{/if}
									</div>
								</li>

								<li class="flex items-start gap-2 rounded-xl bg-white/90 p-2.5">
									<Icon name="trending-up" class="mt-0.5 h-4 w-4 shrink-0 text-accent" />
									<div>
										<span class="font-extrabold text-zinc-900">{t(lang, 'Prediksi, Streak & Lencana:', 'Forecast, Streak & Badges:')}</span>
										<span>
											{t(
												lang,
												' Setiap catatan sesi baca akan menghitung prediksi tanggal selesai aktual, menambah XP & streak harian, serta membuka lencana pencapaian.',
												' Every logged session updates your live finish-date forecast, awards XP & daily streaks, and unlocks achievement badges.'
											)}
										</span>
									</div>
								</li>
							</ul>

							<!-- Per-Book Rotated Schedule Breakdown -->
							{#if scheduledPreview.length > 0}
								<div class="space-y-2 pt-1">
									<div class="text-[11px] font-extrabold tracking-wider text-teal-800 uppercase">
										{scheduledPreview.length > 1
											? t(lang, 'Rotasi Jadwal Mingguanmu', 'Your Weekly Book Rotation')
											: t(lang, 'Jadwal Buku Pertamamu', 'Your Starter Book Schedule')}
									</div>
									{#each scheduledPreview as item (item.book.key)}
										<div class="rounded-xl border border-teal-200/80 bg-white p-3 space-y-2">
											<div class="flex items-center gap-2.5">
												<BookCover
													title={item.book.title}
													author={item.book.author}
													genre={item.book.genre}
													size="sm"
												/>
												<div class="min-w-0 flex-1">
													<div class="truncate text-xs font-black text-zinc-900">{item.book.title}</div>
													<div class="truncate text-[11px] font-semibold text-zinc-500">
														{item.remaining} {t(lang, 'hlm tersisa', 'pg left')} · {dailyPagesTarget} {t(lang, 'hlm/sesi', 'pg/session')}
													</div>
												</div>
												<div class="shrink-0 text-right">
													<div class="text-[10px] font-bold text-zinc-400 uppercase">{t(lang, 'Target', 'Target')}</div>
													<div class="text-xs font-black text-teal-800">{item.formattedDate}</div>
												</div>
											</div>
											<div class="flex flex-wrap items-center gap-1 pt-1 border-t border-zinc-100">
												<span class="text-[10px] font-extrabold text-zinc-400 uppercase mr-1">
													{t(lang, 'Hari:', 'Days:')}
												</span>
												{#each item.assignedDays as dayNum (dayNum)}
													<span class="rounded-md bg-teal-50 border border-teal-200 px-1.5 py-0.5 text-[10px] font-extrabold text-teal-800">
														{dayShortLabel(dayNum)}
													</span>
												{/each}
											</div>
										</div>
									{/each}
								</div>
							{/if}
						</div>

						<!-- Distinct Violet/Indigo Kutu AI Overview Card -->
						<div class="rounded-2xl border border-ai-muted bg-ai-subtle p-4 space-y-2.5">
							<div class="flex flex-wrap items-center justify-between gap-2">
								<span class="inline-flex items-center gap-1.5 text-xs font-extrabold tracking-wider text-ai-text uppercase">
									<Icon name="gemini" class="h-4 w-4 text-ai" />
									{t(lang, 'Peran Kutu AI (Google Gemini)', 'What Kutu AI (Google Gemini) Will Do')}
								</span>
								<span
									class="rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase {geminiConnected
										? 'bg-ai text-white'
										: 'bg-white text-ai/70 border border-ai-muted'}"
								>
									{geminiConnected ? t(lang, 'Aktif', 'Active') : t(lang, 'Nonaktif', 'Off')}
								</span>
							</div>

							{#if geminiConnected}
								<ul class="space-y-1 text-xs font-semibold text-ai-text/90">
									<li>• {t(lang, 'Memberi saran strategi jadwal personal di halaman Jadwal berdasarkan progres bukumu.', 'Provides personal schedule coaching in Planner based on your active books.')}</li>
									<li>• {t(lang, 'Memberi tanggapan & validasi untuk catatan bacaan yang kamu tulis di Detail Buku.', 'Reviews and reflects on the reading takeaways you write in Book Detail.')}</li>
								</ul>

								{#if scheduledPreview.length > 0}
									<div class="pt-1">
										<button
											type="button"
											disabled={loadingAiPreview}
											onclick={handlePreviewAiAdvice}
											class="inline-flex items-center gap-1.5 rounded-xl border border-ai/30 bg-white px-3 py-1.5 text-xs font-extrabold text-ai transition hover:bg-ai-muted/40 disabled:opacity-50"
										>
											<Icon name="gemini" class="h-3.5 w-3.5" />
											<span>
												{loadingAiPreview
													? t(lang, 'Meminta saran Kutu AI...', 'Asking Kutu AI...')
													: t(lang, 'Pratinjau Saran Kutu AI Sekarang', 'Preview Kutu AI Advice Now')}
											</span>
										</button>
									</div>
								{/if}

								{#if aiPreviewError}
									<p class="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs font-bold text-red-700">
										{aiPreviewError}
									</p>
								{/if}

								{#if aiPreview}
									<div class="rounded-xl border border-ai-muted bg-white p-3 space-y-1.5 text-xs">
										<p class="font-extrabold text-ai-text">{aiPreview.summary}</p>
										{#each aiPreview.tips as tip, i (i)}
											<p class="font-medium text-zinc-600">• {tip}</p>
										{/each}
									</div>
								{/if}
							{:else}
								<p class="text-xs font-medium leading-relaxed text-ai-text/80">
									{t(
										lang,
										'Kutu AI belum diaktifkan. Semua fitur inti (rak buku, jadwal rotasi, kalender, prediksi selesai, streak & lencana) tetap berjalan penuh, dan kamu bisa pasang Gemini Key kapan saja di Pengaturan.',
										'Kutu AI is currently off. All core features (shelf, rotated schedule, calendar, predictions, streaks & badges) work fully without it, and you can add a Gemini key anytime in Settings.'
									)}
								</p>
							{/if}
						</div>
					</div>
				{/if}
			</div>
		{/key}

		<!-- Bottom Action Row (Consistent Scale) -->
		<div class="mt-5 space-y-2">
			{#if step < TOTAL_STEPS}
				<button
					type="button"
					disabled={!canProceed}
					onclick={nextStep}
					class="btn-tactile flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-extrabold text-white disabled:opacity-45 {step === 8
						? 'border-blue-900 bg-ai hover:bg-ai-hover'
						: 'border-teal-900 bg-accent hover:bg-accent-hover'}"
				>
					<span>
						{step === 7 && !hasPendingBookInput
							? t(lang, 'Lanjut tanpa buku dulu', 'Continue without books')
							: step === 7 && selectedBooks.length > 0
								? t(
										lang,
										`Lanjut dengan ${selectedBooks.length} buku`,
										`Continue with ${selectedBooks.length} ${selectedBooks.length === 1 ? 'book' : 'books'}`
									)
								: step === 8 && !geminiConnected && !geminiKeyInput.trim()
									? t(lang, 'Lewati dulu, lanjut ke Ringkasan', 'Skip for now, view Overview')
									: t(lang, 'Lanjut', 'Continue')}
					</span>
					<Icon name="arrow-right" class="h-4 w-4" />
				</button>

				{#if step === 7 && hasPendingBookInput}
					<button
						type="button"
						onclick={skipBooksStep}
						class="w-full py-1 text-center text-xs font-bold text-zinc-400 hover:text-zinc-600"
					>
						{t(lang, 'Lewati & kosongkan rak awal', 'Skip & start with an empty shelf')}
					</button>
				{/if}
			{:else}
				<button
					type="submit"
					disabled={submitting}
					class="btn-tactile flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border-teal-900 bg-accent px-4 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-accent-hover disabled:opacity-60"
				>
					<span>
						{submitting
							? t(lang, 'Menyiapkan rak & jadwal...', 'Setting up shelf & schedule...')
							: t(lang, 'Konfirmasi & Mulai Jurnal Baca', 'Confirm & Start Reading Journal')}
					</span>
					{#if !submitting}
						<Icon name="arrow-right" class="h-4 w-4" />
					{/if}
				</button>
			{/if}
		</div>
	</form>

	<form method="POST" action="/auth/logout" class="text-center">
		<button type="submit" class="text-xs font-bold text-zinc-400 hover:text-zinc-600">
			{t(lang, 'Masuk sebagai', 'Signed in as')} {data.user.userEmail} · {t(lang, 'Keluar', 'Sign out')}
		</button>
	</form>
</div>
