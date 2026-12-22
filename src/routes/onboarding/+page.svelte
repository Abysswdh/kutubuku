<script lang="ts">
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import {
		GEMINI_STUDIO_URL,
		clearStoredGeminiKey,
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

	const TOTAL_STEPS = 8;
	const MAX_ONBOARDING_BOOKS = 12;

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let genres = $derived<string[]>(page.data.genres ?? []);

	let step = $state<number>(1);
	let direction = $state<1 | -1>(1);
	let submitting = $state(false);

	// Step 1: Name & Timezone
	let userName = $state('');
	let timezone = $state('Asia/Jakarta');

	// Step 2: Max Concurrent Books
	let maxConcurrentBooks = $state(3);

	// Step 3: Annual Reading Challenge
	let targetBooks = $state(12);
	let targetPages = $state(3600);
	let showCustomGoal = $state(false);

	// Step 4: Preferred Reading Days (ISO 1..7)
	let preferredDays = $state<number[]>([1, 2, 3, 4, 5]);

	// Step 5: Daily Pace Target
	let dailyPagesTarget = $state(20);

	// Step 6: Multi-Book Starter Shelf (Catalog + Custom)
	let bookMode = $state<'catalog' | 'custom'>('catalog');
	let catalogQuery = $state('');
	let selectedBooks = $state<SelectedShelfBook[]>([]);
	let customTitle = $state('');
	let customAuthor = $state('');
	let customGenre = $state('');
	let customPages = $state('250');
	let customCurrentPage = $state('0');
	let customSeq = $state(1);

	// Step 7: Optional Gemini BYOK (stored strictly in browser localStorage)
	let geminiKeyInput = $state('');
	let showGeminiKey = $state(false);
	let testingGemini = $state(false);
	let geminiStatus = $state<{ ok: boolean; message: string } | null>(null);
	let geminiConnected = $state(false);

	onMount(() => {
		if (!userName && data.user.userName) {
			userName = data.user.userName;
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
		if (step === 2) return 'thinking';
		if (step === 3) return 'excited';
		if (step === 4) return 'thinking';
		if (step === 5) return 'focus';
		if (step === 6) return selectedBooks.length > 0 ? 'excited' : 'reading';
		if (step === 7) return geminiConnected ? 'cheering' : 'excited';
		return 'cheering';
	});

	let kutuPrompt = $derived.by(() => {
		switch (step) {
			case 1:
				return t(lang, 'Halo! Kutu panggil kamu siapa?', 'Hi there! What should Kutu call you?');
			case 2:
				return t(
					lang,
					'Biasanya kamu nyaman baca berapa buku sekaligus?',
					'How many books do you like reading at the same time?'
				);
			case 3:
				return t(
					lang,
					`Di ${data.currentYear}, target bacamu seberapa rutin?`,
					`What pace feels realistic for your ${data.currentYear} reading goal?`
				);
			case 4:
				return t(
					lang,
					'Hari apa saja kamu biasanya sempat membaca?',
					'Which days of the week can you usually make time to read?'
				);
			case 5:
				return t(
					lang,
					'Sekali duduk, biasanya kuat baca berapa halaman?',
					'About how many pages feel comfortable in one reading day?'
				);
			case 6:
				return t(
					lang,
					'Buku apa saja yang sedang kamu baca atau punya di rak? Pilih lebih dari satu juga boleh!',
					'Which books are you reading or keeping on your shelf? Feel free to pick more than one!'
				);
			case 7:
				return t(
					lang,
					'Mau aktifkan Kutu AI? Gratis pakai Gemini API Key pribadimu — boleh dilewati dulu!',
					'Want to enable Kutu AI? Free with your own Gemini API key — totally optional!'
				);
			default:
				return t(
					lang,
					'Beres! Kutu sudah susun rak & rotasi jadwal bacamu.',
					'All set! Kutu organized your starter shelf and reading rotation.'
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
		if (step === 3) return targetBooks >= 1 && targetPages >= 100;
		if (step === 4) return preferredDays.length >= 1;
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
	}

	function nextStep() {
		if (!canProceed || step >= TOTAL_STEPS) return;
		if (step === 6 && bookMode === 'custom' && customTitle.trim().length > 0) {
			addCustomBook();
		}
		if (step === 7) {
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
		step = 7;
	}
</script>

<svelte:head>
	<title>{t(lang, 'Mulai — Kutubuku', 'Get Started — Kutubuku')}</title>
</svelte:head>

<LoadingOverlay
	active={submitting}
	{lang}
	message={t(lang, 'Menyiapkan rak & rotasi jadwal bacamu...', 'Setting up your shelf & reading rotation...')}
/>

<div class="space-y-6">
	<!-- Duolingo-Style Top Progress Header -->
	<div class="flex items-center gap-3.5">
		{#if step > 1}
			<button
				type="button"
				onclick={prevStep}
				aria-label={t(lang, 'Langkah sebelumnya', 'Previous step')}
				class="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border-2 border-zinc-200 bg-white text-zinc-600 transition hover:bg-zinc-50 hover:text-zinc-900"
			>
				<Icon name="arrow-left" class="h-4 w-4" />
			</button>
		{:else}
			<img src="/brand/logo-mark-teal.svg" alt="Kutubuku" class="h-9 w-9 shrink-0" />
		{/if}

		<div class="h-3.5 flex-1 overflow-hidden rounded-full bg-zinc-200/90">
			<div
				class="h-full rounded-full bg-gradient-to-r from-teal-600 to-emerald-500 transition-all duration-300 ease-out"
				style="width: {progressPercent}%"
			></div>
		</div>

		<span class="shrink-0 text-xs font-extrabold text-zinc-400 tabular-nums">
			{step}/{TOTAL_STEPS}
		</span>
	</div>

	<!-- Kutu + Friendly Speech Bubble -->
	{#if step === TOTAL_STEPS}
		<div class="flex flex-col items-center gap-3 pt-1 text-center">
			<Mascot mood={mascotMood} size="xl" label="Kutu" />
			<div class="relative w-full rounded-2xl border-2 border-zinc-200 bg-white px-5 py-4 shadow-2xs">
				<div
					class="absolute -top-2 left-1/2 h-3.5 w-3.5 -translate-x-1/2 rotate-45 border-t-2 border-l-2 border-zinc-200 bg-white"
					aria-hidden="true"
				></div>
				<p class="relative text-base font-extrabold leading-snug text-zinc-900 sm:text-lg">
					{kutuPrompt}
				</p>
			</div>
		</div>
	{:else}
		<div class="flex items-center gap-3.5 pt-1 sm:gap-5">
			<div class="shrink-0">
				<Mascot mood={mascotMood} size="lg" class="w-24 sm:w-36" label="Kutu" />
			</div>
			<div class="relative flex-1 rounded-2xl border-2 border-zinc-200 bg-white px-4 py-4 shadow-2xs sm:px-5 sm:py-4.5">
				<div
					class="absolute top-1/2 -left-2 h-3.5 w-3.5 -translate-y-1/2 rotate-45 border-b-2 border-l-2 border-zinc-200 bg-white"
					aria-hidden="true"
				></div>
				<p class="relative text-base font-extrabold leading-snug text-zinc-900 sm:text-lg">
					{kutuPrompt}
				</p>
			</div>
		</div>
	{/if}

	<!-- Single Native Form (Submits All Steps Cleanly on Step 7) -->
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
		class="relative rounded-3xl border-2 border-zinc-200/90 bg-white p-6 shadow-sm sm:p-8"
	>
		<!-- Always-present hidden form values across all steps -->
		<input type="hidden" name="userName" value={userName} />
		<input type="hidden" name="timezone" value={timezone} />
		<input type="hidden" name="maxConcurrentBooks" value={maxConcurrentBooks} />
		<input type="hidden" name="targetBooks" value={targetBooks} />
		<input type="hidden" name="targetPages" value={targetPages} />
		<input type="hidden" name="preferredDays" value={preferredDays.join(',')} />
		<input type="hidden" name="dailyPagesTarget" value={dailyPagesTarget} />
		<input type="hidden" name="selectedBooksJson" value={selectedBooksJson} />

		{#if form?.error}
			<div class="mb-5 flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-bold text-red-700">
				<Icon name="alert-triangle" class="h-4 w-4 shrink-0" />
				<span>{form.error}</span>
			</div>
		{/if}

		{#key step}
			<div in:fly={{ x: direction * 24, duration: 210 }} class="space-y-5">
				<!-- STEP 1: NAME -->
				{#if step === 1}
					<div class="space-y-4">
						<label class="block space-y-2">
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
								class="w-full rounded-2xl border-2 border-zinc-200 bg-zinc-50 px-5 py-4 text-lg font-extrabold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
							/>
						</label>

						<div class="flex items-center justify-between rounded-2xl border border-zinc-200/80 bg-zinc-50 px-4 py-3 text-xs font-semibold text-zinc-500 sm:text-sm">
							<span class="inline-flex items-center gap-2">
								<Icon name="globe" class="h-4 w-4 text-accent" />
								{t(lang, 'Zona waktu otomatis', 'Auto-detected timezone')}
							</span>
							<span class="font-extrabold text-zinc-800">{timezone}</span>
						</div>
					</div>

				<!-- STEP 2: CONCURRENT BOOKS -->
				{:else if step === 2}
					<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
						{#each concurrentOptions as opt (opt.count)}
							{@const selected = maxConcurrentBooks === opt.count}
							<button
								type="button"
								onclick={() => (maxConcurrentBooks = opt.count)}
								class="flex w-full items-start justify-between gap-3 rounded-2xl border-2 p-4 text-left transition-all sm:p-5 {selected
									? 'border-accent bg-accent-subtle text-accent-text shadow-2xs'
									: 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50'}"
							>
								<div class="min-w-0">
									<div class="flex flex-wrap items-center gap-2">
										<span class="text-base font-black">{opt.title}</span>
										{#if opt.badge}
											<span class="rounded-md bg-accent px-2 py-0.5 text-[10px] font-extrabold text-white">
												{opt.badge}
											</span>
										{/if}
									</div>
									<p class="mt-1 text-xs font-medium leading-relaxed opacity-80">{opt.desc}</p>
								</div>
								<span
									class="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 {selected
										? 'border-accent bg-accent text-white'
										: 'border-zinc-300 bg-white'}"
								>
									{#if selected}
										<Icon name="check" class="h-3.5 w-3.5" strokeWidth={2.8} />
									{/if}
								</span>
							</button>
						{/each}
					</div>

				<!-- STEP 3: ANNUAL GOAL -->
				{:else if step === 3}
					<div class="space-y-3">
						{#each goalPresets as preset (preset.books)}
							{@const selected = targetBooks === preset.books && !showCustomGoal}
							<button
								type="button"
								onclick={() => {
									targetBooks = preset.books;
									targetPages = preset.pages;
									showCustomGoal = false;
								}}
								class="flex w-full items-center justify-between gap-3 rounded-2xl border-2 px-5 py-4 text-left transition-all sm:py-4.5 {selected
									? 'border-accent bg-accent-subtle text-accent-text shadow-2xs'
									: 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50'}"
							>
								<div class="min-w-0">
									<div class="flex flex-wrap items-center gap-2">
										<span class="text-base font-black">{preset.label}</span>
										<span class="text-xs font-extrabold opacity-80">· {preset.books} {t(lang, 'buku', 'books')}</span>
										{#if preset.badge}
											<span class="rounded-md bg-reward px-2 py-0.5 text-[10px] font-extrabold text-white">
												{preset.badge}
											</span>
										{/if}
									</div>
									<p class="mt-0.5 text-xs font-medium opacity-75 sm:text-sm">{preset.desc}</p>
								</div>
								<span
									class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 {selected
										? 'border-accent bg-accent text-white'
										: 'border-zinc-300 bg-white'}"
								>
									{#if selected}
										<Icon name="check" class="h-3.5 w-3.5" strokeWidth={2.8} />
									{/if}
								</span>
							</button>
						{/each}

						<button
							type="button"
							onclick={() => (showCustomGoal = !showCustomGoal)}
							class="w-full py-1.5 text-center text-xs font-extrabold text-accent hover:underline"
						>
							{showCustomGoal
								? t(lang, 'Sembunyikan angka manual', 'Hide custom numbers')
								: t(lang, 'Atau sesuaikan angka sendiri', 'Or set custom numbers')}
						</button>

						{#if showCustomGoal}
							<div class="grid grid-cols-2 gap-3 rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
								<label class="block space-y-1">
									<span class="text-xs font-extrabold text-zinc-600">{t(lang, 'Buku / tahun', 'Books / year')}</span>
									<input
										type="number"
										min="1"
										max="365"
										bind:value={targetBooks}
										class="w-full rounded-xl border-2 border-zinc-200 bg-white px-3.5 py-2.5 text-sm font-bold text-zinc-900 focus:border-accent focus:outline-none"
									/>
								</label>
								<label class="block space-y-1">
									<span class="text-xs font-extrabold text-zinc-600">{t(lang, 'Halaman / tahun', 'Pages / year')}</span>
									<input
										type="number"
										min="100"
										step="1"
										bind:value={targetPages}
										class="w-full rounded-xl border-2 border-zinc-200 bg-white px-3.5 py-2.5 text-sm font-bold text-zinc-900 focus:border-accent focus:outline-none"
									/>
								</label>
							</div>
							{#if targetBooks < 1 || targetPages < 100}
								<p class="text-xs font-bold text-amber-700">
									{t(lang, 'Minimal 1 buku dan 100 halaman per tahun.', 'Minimum 1 book and 100 pages per year.')}
								</p>
							{/if}
						{/if}
					</div>

				<!-- STEP 4: PREFERRED READING DAYS -->
				{:else if step === 4}
					<div class="space-y-5">
						<div class="flex flex-wrap gap-2">
							<button
								type="button"
								onclick={() => (preferredDays = [1, 2, 3, 4, 5, 6, 7])}
								class="rounded-xl border-2 px-3.5 py-2 text-xs font-extrabold transition {preferredDays.length === 7
									? 'border-accent bg-accent-subtle text-accent-text'
									: 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'}"
							>
								{t(lang, 'Setiap Hari', 'Every Day')}
							</button>
							<button
								type="button"
								onclick={() => (preferredDays = [1, 2, 3, 4, 5])}
								class="rounded-xl border-2 px-3.5 py-2 text-xs font-extrabold transition {preferredDays.join(',') === '1,2,3,4,5'
									? 'border-accent bg-accent-subtle text-accent-text'
									: 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'}"
							>
								{t(lang, 'Hari Kerja', 'Weekdays')}
							</button>
							<button
								type="button"
								onclick={() => (preferredDays = [6, 7])}
								class="rounded-xl border-2 px-3.5 py-2 text-xs font-extrabold transition {preferredDays.join(',') === '6,7'
									? 'border-accent bg-accent-subtle text-accent-text'
									: 'border-zinc-200 bg-white text-zinc-600 hover:bg-zinc-50'}"
							>
								{t(lang, 'Akhir Pekan', 'Weekends')}
							</button>
						</div>

						<div class="grid grid-cols-7 gap-2">
							{#each weekDayOptions as opt (opt.day)}
								{@const active = preferredDays.includes(opt.day)}
								<button
									type="button"
									onclick={() => toggleDay(opt.day)}
									class="flex flex-col items-center justify-center rounded-2xl border-2 py-4 text-xs font-extrabold transition-all sm:py-5 sm:text-sm {active
										? 'border-accent bg-accent text-white shadow-2xs'
										: 'border-zinc-200 bg-zinc-50 text-zinc-500 hover:border-zinc-300'}"
								>
									<span>{opt.short}</span>
								</button>
							{/each}
						</div>

						<p class="text-center text-xs font-semibold text-zinc-500 sm:text-sm">
							{t(
								lang,
								`Kamu memilih ${preferredDays.length} hari baca per minggu.`,
								`You picked ${preferredDays.length} reading day${preferredDays.length === 1 ? '' : 's'} per week.`
							)}
						</p>
					</div>

				<!-- STEP 5: DAILY PACE -->
				{:else if step === 5}
					<div class="space-y-4">
						<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
							{#each paceOptions as opt (opt.pages)}
								{@const selected = dailyPagesTarget === opt.pages}
								<button
									type="button"
									onclick={() => (dailyPagesTarget = opt.pages)}
									class="flex w-full items-start justify-between gap-3 rounded-2xl border-2 p-4 text-left transition-all sm:p-5 {selected
										? 'border-accent bg-accent-subtle text-accent-text shadow-2xs'
										: 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50'}"
								>
									<div class="min-w-0">
										<div class="flex flex-wrap items-center gap-2">
											<span class="text-base font-black">{opt.label}</span>
											{#if opt.badge}
												<span class="rounded-md bg-accent px-2 py-0.5 text-[10px] font-extrabold text-white">
													{opt.badge}
												</span>
											{/if}
										</div>
										<p class="mt-1 text-xs font-medium leading-relaxed opacity-80">{opt.hint}</p>
									</div>
									<span
										class="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 {selected
											? 'border-accent bg-accent text-white'
											: 'border-zinc-300 bg-white'}"
									>
										{#if selected}
											<Icon name="check" class="h-3.5 w-3.5" strokeWidth={2.8} />
										{/if}
									</span>
								</button>
							{/each}
						</div>

						<div class="rounded-2xl bg-zinc-50 px-4 py-3 text-center text-xs font-bold text-zinc-600 sm:text-sm">
							{t(
								lang,
								`Estimasi mingguan: ~${dailyPagesTarget * preferredDays.length} halaman / minggu`,
								`Weekly estimate: ~${dailyPagesTarget * preferredDays.length} pages / week`
							)}
						</div>
					</div>

				<!-- STEP 6: MULTI-BOOK STARTER SHELF BUILDER -->
				{:else if step === 6}
					<div class="space-y-4">
						<!-- Live Starter Shelf List -->
						{#if selectedBooks.length > 0}
							<div class="rounded-2xl border-2 border-teal-200 bg-teal-50/50 p-3.5 sm:p-4 space-y-3">
								<div class="flex flex-wrap items-center justify-between gap-2">
									<span class="inline-flex items-center gap-1.5 text-xs font-extrabold text-teal-900">
										<Icon name="library" class="h-4 w-4 text-accent" />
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

								<div class="space-y-2 max-h-56 overflow-y-auto pr-0.5">
									{#each selectedBooks as book, idx (book.key)}
										{@const isReading = idx < maxConcurrentBooks}
										<div class="flex items-center gap-3 rounded-xl border border-zinc-200/90 bg-white p-2.5 shadow-2xs">
											<BookCover title={book.title} author={book.author} genre={book.genre} size="sm" />
											<div class="min-w-0 flex-1">
												<div class="flex flex-wrap items-center gap-1.5">
													<span class="truncate text-xs font-extrabold text-zinc-900">{book.title}</span>
													<span
														class="shrink-0 rounded-full px-2 py-0.5 text-[10px] font-extrabold {isReading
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
													class="w-16 rounded-lg border-2 border-zinc-200 bg-zinc-50 px-2 py-1 text-center text-xs font-extrabold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
												/>
											</label>

											<button
												type="button"
												onclick={() => removeSelectedBook(book.key)}
												aria-label={t(lang, `Hapus ${book.title}`, `Remove ${book.title}`)}
												class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition hover:bg-red-50 hover:text-red-600"
											>
												<Icon name="x" class="h-4 w-4" />
											</button>
										</div>
									{/each}
								</div>

								{#if plannedBooks.length > 0}
									<p class="text-[11px] font-semibold text-teal-800">
										{t(
											lang,
											`${maxConcurrentBooks} buku pertama langsung dibuatkan jadwal rotasi mingguan, sisanya masuk daftar Rencana.`,
											`Your first ${maxConcurrentBooks} books get an automatic rotated weekly schedule; the rest are saved as Planned.`
										)}
									</p>
								{/if}
							</div>
						{/if}

						<!-- Catalog vs Custom Switcher -->
						{#if data.catalogBooks.length > 0}
							<div class="grid grid-cols-2 gap-1.5 rounded-xl bg-zinc-100 p-1 text-xs font-extrabold">
								<button
									type="button"
									onclick={() => (bookMode = 'catalog')}
									class="rounded-lg py-2.5 transition {bookMode === 'catalog'
										? 'bg-white text-zinc-900 shadow-2xs'
										: 'text-zinc-500 hover:text-zinc-700'}"
								>
									{t(lang, 'Pilih dari Katalog', 'Pick from Catalog')}
								</button>
								<button
									type="button"
									onclick={() => (bookMode = 'custom')}
									class="rounded-lg py-2.5 transition {bookMode === 'custom'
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
									class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 py-2.5 pr-3.5 pl-10 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none sm:text-sm"
								/>
							</div>

							<div class="grid max-h-64 grid-cols-1 gap-2 overflow-y-auto pr-0.5 sm:grid-cols-2">
								{#if filteredCatalog.length === 0}
									<div class="col-span-full rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 p-5 text-center space-y-2">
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
											class="flex w-full items-center gap-3 rounded-2xl border-2 p-2.5 text-left transition disabled:opacity-45 {picked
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
												class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 {picked
													? 'border-accent bg-accent text-white'
													: 'border-zinc-300 bg-white'}"
											>
												{#if picked}
													<Icon name="check" class="h-3.5 w-3.5" strokeWidth={2.8} />
												{/if}
											</span>
										</button>
									{/each}
								{/if}
							</div>
						{:else}
							<div class="space-y-3 rounded-2xl border border-zinc-200 bg-zinc-50/70 p-4">
								<input
									type="text"
									bind:value={customTitle}
									placeholder={t(lang, 'Judul buku (mis. Filosofi Teras)', 'Book title (e.g. Atomic Habits)')}
									class="w-full rounded-xl border-2 border-zinc-200 bg-white px-3.5 py-2.5 text-sm font-semibold text-zinc-900 focus:border-accent focus:outline-none"
								/>
								<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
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
										placeholder={t(lang, 'Halaman saat ini (0)', 'Current page (0)')}
										class="w-full rounded-xl border-2 border-zinc-200 bg-white px-3 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:outline-none"
									/>
								</div>
								<GenreSelect bind:value={customGenre} {genres} {lang} />

								<button
									type="button"
									onclick={addCustomBook}
									disabled={!customTitle.trim() || selectedBooks.length >= MAX_ONBOARDING_BOOKS}
									class="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border-2 border-accent bg-white px-4 py-2.5 text-xs font-extrabold text-accent transition hover:bg-accent-subtle disabled:opacity-45"
								>
									<Icon name="plus" class="h-4 w-4" />
									<span>{t(lang, 'Tambahkan ke Rak Awal', 'Add to Starter Shelf')}</span>
								</button>
							</div>
						{/if}
					</div>

				<!-- STEP 7: OPTIONAL GEMINI BYOK -->
				{:else if step === 7}
					<div class="space-y-4">
						<!-- Quick 3-Step Visual Guide (Drop a tutorial PNG/video in static/tutorials/ anytime) -->
						<div class="rounded-2xl border border-teal-200/80 bg-teal-50/50 p-4 space-y-3">
							<div class="flex flex-wrap items-center justify-between gap-2">
								<span class="inline-flex items-center gap-1.5 text-xs font-extrabold text-teal-900">
									<Icon name="star" class="h-4 w-4 text-accent" />
									{t(lang, 'Cara Dapat Gemini API Key Gratis (~1 Menit)', 'How to Get a Free Gemini API Key (~1 Min)')}
								</span>
								<a
									href={GEMINI_STUDIO_URL}
									target="_blank"
									rel="noopener noreferrer"
									class="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1 text-[11px] font-extrabold text-white transition hover:bg-accent-hover"
								>
									<span>{t(lang, 'Buka Google AI Studio', 'Open Google AI Studio')}</span>
									<Icon name="arrow-right" class="h-3 w-3" />
								</a>
							</div>

							<ol class="grid grid-cols-1 gap-2 sm:grid-cols-3 text-xs">
								<li class="rounded-xl border border-teal-200/70 bg-white p-3 space-y-1">
									<span class="inline-flex h-5 w-5 items-center justify-center rounded-full bg-accent-subtle text-[11px] font-black text-accent">1</span>
									<p class="font-extrabold text-zinc-900">{t(lang, 'Masuk AI Studio', 'Open AI Studio')}</p>
									<p class="text-[11px] font-medium text-zinc-500">
										{t(lang, 'Login pakai akun Google biasa (gratis, tanpa kartu kredit).', 'Sign in with any Google account (free, no card needed).')}
									</p>
								</li>
								<li class="rounded-xl border border-teal-200/70 bg-white p-3 space-y-1">
									<span class="inline-flex h-5 w-5 items-center justify-center rounded-full bg-accent-subtle text-[11px] font-black text-accent">2</span>
									<p class="font-extrabold text-zinc-900">{t(lang, 'Buat API Key', 'Create API Key')}</p>
									<p class="text-[11px] font-medium text-zinc-500">
										{t(lang, 'Klik "Create API key" lalu salin kode yang diawali AIza...', 'Click "Create API key" and copy the code starting with AIza...')}
									</p>
								</li>
								<li class="rounded-xl border border-teal-200/70 bg-white p-3 space-y-1">
									<span class="inline-flex h-5 w-5 items-center justify-center rounded-full bg-accent-subtle text-[11px] font-black text-accent">3</span>
									<p class="font-extrabold text-zinc-900">{t(lang, 'Tempel & Tes', 'Paste & Test')}</p>
									<p class="text-[11px] font-medium text-zinc-500">
										{t(lang, 'Aktifkan saran jadwal personal & tanggapan Kutu AI di catatanmu.', 'Unlock personal schedule tips & Kutu AI reading reflections.')}
									</p>
								</li>
							</ol>
							<!-- Optional tutorial media slot: place /tutorials/gemini-guide.png or .mp4 in static/tutorials/ and render here -->
						</div>

						<!-- Key Input + Live Test -->
						<div class="space-y-2.5">
							<label for="onboarding-gemini-key" class="flex items-center justify-between text-xs font-extrabold text-zinc-700">
								<span>{t(lang, 'Google Gemini API Key (Opsional)', 'Google Gemini API Key (Optional)')}</span>
								{#if geminiConnected}
									<span class="inline-flex items-center gap-1 rounded-md bg-emerald-100 px-2 py-0.5 text-[10px] font-extrabold text-emerald-700">
										<Icon name="check" class="h-3 w-3" strokeWidth={2.8} />
										{t(lang, 'Aktif di browser ini', 'Active in this browser')}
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
									class="min-w-0 flex-1 rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm font-mono font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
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
									class="inline-flex items-center gap-1.5 rounded-xl border-2 border-accent bg-accent-subtle px-3.5 py-2 text-xs font-extrabold text-accent-text transition hover:bg-teal-100 disabled:opacity-45"
								>
									<Icon name="zap" class="h-3.5 w-3.5" />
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
									class="flex items-center gap-2 rounded-xl border px-3.5 py-2.5 text-xs font-bold {geminiStatus.ok
										? 'border-emerald-200 bg-emerald-50 text-emerald-800'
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
										'Kunci hanya tersimpan di browser perangkatmu (localStorage) dan tidak pernah disimpan ke database.',
										'Your key stays only in this browser (localStorage) and is never stored in our database.'
									)}
								</span>
							</p>
						</div>
					</div>

				<!-- STEP 8: SUMMARY PAYOFF + ROTATED SCHEDULE PREVIEW -->
				{:else}
					<div class="relative space-y-5">
						<ConfettiBurst active={true} />

						<div class="grid grid-cols-2 gap-3">
							<div class="rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
								<span class="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-zinc-400 uppercase">
									<Icon name="trophy" class="h-4 w-4 text-reward" />
									{t(lang, `Target ${data.currentYear}`, `${data.currentYear} Goal`)}
								</span>
								<div class="mt-1.5 text-lg font-black text-zinc-900">
									{targetBooks} {t(lang, 'buku', 'books')}
								</div>
								<div class="text-xs font-semibold text-zinc-500">
									{targetPages.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')} {t(lang, 'hlm/tahun', 'pages/yr')}
								</div>
							</div>

							<div class="rounded-2xl border border-zinc-200 bg-zinc-50 p-4">
								<span class="inline-flex items-center gap-1.5 text-[11px] font-extrabold text-zinc-400 uppercase">
									<Icon name="calendar" class="h-4 w-4 text-accent" />
									{t(lang, 'Ritme Baca', 'Reading Rhythm')}
								</span>
								<div class="mt-1.5 text-lg font-black text-zinc-900">
									{dailyPagesTarget} {t(lang, 'hlm/sesi', 'pg/session')}
								</div>
								<div class="text-xs font-semibold text-zinc-500">
									{preferredDays.length} {t(lang, 'hari/minggu', 'days/week')} · {t(lang, 'maks', 'max')} {maxConcurrentBooks}
								</div>
							</div>
						</div>

						{#if geminiConnected}
							<div class="flex items-center justify-between rounded-2xl border border-emerald-200 bg-emerald-50/70 px-4 py-2.5 text-xs font-bold text-emerald-800">
								<span class="inline-flex items-center gap-1.5">
									<Icon name="star" class="h-4 w-4 text-emerald-600" />
									<span>{t(lang, 'Kutu AI (Gemini) aktif di browser ini', 'Kutu AI (Gemini) active in this browser')}</span>
								</span>
								<span class="rounded-md bg-white px-2 py-0.5 text-[10px] font-extrabold text-emerald-700 uppercase">BYOK</span>
							</div>
						{/if}

						{#if scheduledPreview.length > 0}
							<div class="rounded-2xl border-2 border-teal-200 bg-teal-50/70 p-4 sm:p-5 space-y-3.5">
								<div class="flex flex-wrap items-center justify-between gap-2">
									<span class="inline-flex items-center gap-1.5 text-xs font-extrabold tracking-wider text-teal-800 uppercase">
										<Icon name="calendar" class="h-4 w-4" />
										{scheduledPreview.length > 1
											? t(lang, 'Rotasi Jadwal Mingguanmu', 'Your Rotated Weekly Schedule')
											: t(lang, 'Jadwal Buku Pertamamu', 'Your Starter Reading Schedule')}
									</span>
									<span class="rounded-full bg-white px-2.5 py-0.5 text-[11px] font-extrabold text-teal-800">
										{scheduledPreview.length} {t(lang, 'buku aktif', 'active')}
									</span>
								</div>

								<div class="space-y-2.5">
									{#each scheduledPreview as item (item.book.key)}
										<div class="rounded-2xl border border-teal-200/80 bg-white p-3.5 space-y-2.5 shadow-2xs">
											<div class="flex items-center gap-3">
												<BookCover
													title={item.book.title}
													author={item.book.author}
													genre={item.book.genre}
													size="sm"
												/>
												<div class="min-w-0 flex-1">
													<div class="truncate text-sm font-black text-zinc-900">{item.book.title}</div>
													<div class="truncate text-xs font-semibold text-zinc-500">
														{item.remaining} {t(lang, 'halaman tersisa', 'pages left')} · {dailyPagesTarget} {t(lang, 'hlm/sesi', 'pg/session')}
													</div>
												</div>
												<div class="shrink-0 text-right">
													<div class="text-[10px] font-bold text-zinc-400 uppercase">
														{t(lang, 'Estimasi', 'Est. finish')}
													</div>
													<div class="text-xs font-black text-teal-800">
														{item.formattedDate}
													</div>
												</div>
											</div>

											<div class="flex flex-wrap items-center gap-1.5 pt-1 border-t border-zinc-100">
												<span class="text-[10px] font-extrabold text-zinc-400 uppercase mr-1">
													{t(lang, 'Hari Baca:', 'Read on:')}
												</span>
												{#each item.assignedDays as dayNum (dayNum)}
													<span class="rounded-lg bg-teal-50 border border-teal-200 px-2 py-0.5 text-[11px] font-extrabold text-teal-800">
														{dayShortLabel(dayNum)}
													</span>
												{/each}
											</div>
										</div>
									{/each}
								</div>

								{#if plannedBooks.length > 0}
									<div class="flex items-center justify-between rounded-xl bg-white/80 px-3.5 py-2.5 text-xs">
										<span class="font-bold text-zinc-600">
											{t(lang, 'Masuk daftar Rencana', 'Queued as Planned')}
										</span>
										<span class="font-extrabold text-amber-700">
											+{plannedBooks.length} {t(lang, 'buku', plannedBooks.length === 1 ? 'book' : 'books')}
										</span>
									</div>
								{/if}
							</div>
						{:else}
							<div class="rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 px-5 py-4 text-center text-xs font-semibold text-zinc-500 sm:text-sm">
								{t(
									lang,
									'Kamu bisa menambahkan buku kapan saja dari Jurnal atau Katalog.',
									'You can add books anytime from your Journal or Catalog.'
								)}
							</div>
						{/if}
					</div>
				{/if}
			</div>
		{/key}

		<!-- Bottom Action Row -->
		<div class="mt-7 space-y-2.5">
			{#if step < TOTAL_STEPS}
				<button
					type="button"
					disabled={!canProceed}
					onclick={nextStep}
					class="btn-tactile flex min-h-[52px] w-full items-center justify-center gap-2 rounded-2xl border-teal-900 bg-accent px-5 py-3.5 text-base font-extrabold text-white hover:bg-accent-hover disabled:opacity-45"
				>
					<span>
						{step === 6 && !hasPendingBookInput
							? t(lang, 'Lanjut tanpa buku dulu', 'Continue without books')
							: step === 6 && selectedBooks.length > 0
								? t(
										lang,
										`Lanjut dengan ${selectedBooks.length} buku`,
										`Continue with ${selectedBooks.length} ${selectedBooks.length === 1 ? 'book' : 'books'}`
									)
								: step === 7 && !geminiConnected && !geminiKeyInput.trim()
									? t(lang, 'Lewati dulu, atur nanti di Pengaturan', 'Skip for now, set up later in Settings')
									: t(lang, 'Lanjut', 'Continue')}
					</span>
					<Icon name="arrow-right" class="h-4 w-4" />
				</button>

				{#if step === 6 && hasPendingBookInput}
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
					class="btn-tactile flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl border-teal-900 bg-accent px-5 py-3.5 text-base font-extrabold text-white shadow-sm hover:bg-accent-hover disabled:opacity-60"
				>
					<span>
						{submitting
							? t(lang, 'Menyiapkan rak & jadwal...', 'Setting up shelf & schedule...')
							: t(lang, 'Mulai Jurnal Baca', 'Start Reading Journal')}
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
