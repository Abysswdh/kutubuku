<script lang="ts">
	import { onMount } from 'svelte';
	import { fly } from 'svelte/transition';
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import BookCover from '$lib/components/BookCover.svelte';
	import ConfettiBurst from '$lib/components/ConfettiBurst.svelte';
	import GenreSelect from '$lib/components/GenreSelect.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Mascot, { type MascotMood } from '$lib/components/Mascot.svelte';
	import type { PageProps } from './$types';

	let { data, form }: PageProps = $props();

	const TOTAL_STEPS = 7;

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

	// Step 6: Optional First Book (Catalog or Custom)
	let bookMode = $state<'catalog' | 'custom'>('catalog');
	let catalogQuery = $state('');
	let selectedCatalogBookId = $state('');
	let firstBookTitle = $state('');
	let firstBookAuthor = $state('');
	let firstBookGenre = $state('');
	let firstBookPages = $state('250');
	let firstBookCurrentPage = $state('0');

	onMount(() => {
		if (!userName && data.user.userName) {
			userName = data.user.userName;
		}
		if (data.catalogBooks.length === 0) {
			bookMode = 'custom';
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
		if (step === 6) return activeFirstBook ? 'excited' : 'reading';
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
					'Lagi baca buku apa sekarang? (Boleh dilewati dulu!)',
					'What book are you reading right now? (Optional!)'
				);
			default:
				return t(
					lang,
					'Beres! Kutu sudah siapkan rencana bacamu.',
					'All set! Kutu put together your starter reading plan.'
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
			desc: t(lang, 'Cocok untuk selang-seling fiksi & non-fiksi', 'Great for alternating fiction & non-fiction')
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
		if (!q) return data.catalogBooks.slice(0, 8);
		return data.catalogBooks
			.filter(
				(b) =>
					b.title.toLowerCase().includes(q) ||
					b.author.toLowerCase().includes(q) ||
					b.genre.toLowerCase().includes(q)
			)
			.slice(0, 8);
	});

	let selectedCatalogBook = $derived(
		data.catalogBooks.find((b) => b.bookId === selectedCatalogBookId) ?? null
	);

	let activeFirstBook = $derived.by(() => {
		if (bookMode === 'catalog' && selectedCatalogBook) {
			return {
				title: selectedCatalogBook.title,
				author: selectedCatalogBook.author,
				genre: selectedCatalogBook.genre,
				totalPages: selectedCatalogBook.pageCount
			};
		}
		if (bookMode === 'custom' && firstBookTitle.trim()) {
			return {
				title: firstBookTitle.trim(),
				author: firstBookAuthor.trim() || t(lang, 'Penulis tidak diketahui', 'Unknown Author'),
				genre: firstBookGenre.trim() || 'General',
				totalPages: Math.max(1, Math.round(Number(firstBookPages) || 250))
			};
		}
		return null;
	});

	let projectedFinishInfo = $derived.by(() => {
		if (!activeFirstBook) return null;
		const startPage = Math.max(
			0,
			Math.min(Math.round(Number(firstBookCurrentPage) || 0), Math.max(0, activeFirstBook.totalPages - 1))
		);
		const remaining = Math.max(1, activeFirstBook.totalPages - startPage);
		const sessionsNeeded = Math.ceil(remaining / Math.max(1, dailyPagesTarget));
		const days = preferredDays.length > 0 ? preferredDays : [1, 2, 3, 4, 5, 6, 7];

		const cursor = new Date();
		cursor.setDate(cursor.getDate() + 1);
		let matched = 0;
		let finishDate = new Date(cursor);

		for (let i = 0; i < 3650 && matched < sessionsNeeded; i++) {
			const isoDay = cursor.getDay() === 0 ? 7 : cursor.getDay();
			if (days.includes(isoDay)) {
				matched++;
				finishDate = new Date(cursor);
			}
			cursor.setDate(cursor.getDate() + 1);
		}

		return {
			remaining,
			sessionsNeeded,
			formattedDate: finishDate.toLocaleDateString(lang === 'id' ? 'id-ID' : 'en-US', {
				day: 'numeric',
				month: 'long',
				year: 'numeric'
			})
		};
	});

	let canProceed = $derived.by(() => {
		if (step === 1) return userName.trim().length >= 2;
		if (step === 3) return targetBooks >= 1 && targetPages >= 100;
		if (step === 4) return preferredDays.length >= 1;
		return true;
	});

	function nextStep() {
		if (!canProceed || step >= TOTAL_STEPS) return;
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

	function pickCatalogBook(bookId: string) {
		selectedCatalogBookId = selectedCatalogBookId === bookId ? '' : bookId;
		firstBookCurrentPage = '0';
	}

	function skipFirstBook() {
		selectedCatalogBookId = '';
		firstBookTitle = '';
		firstBookAuthor = '';
		firstBookGenre = '';
		firstBookCurrentPage = '0';
		direction = 1;
		step = 7;
	}
</script>

<svelte:head>
	<title>{t(lang, 'Mulai — Kutubuku', 'Get Started — Kutubuku')}</title>
</svelte:head>

<div class="space-y-5">
	<!-- Duolingo-Style Top Progress Header -->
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

		<div class="h-3 flex-1 overflow-hidden rounded-full bg-zinc-200/90">
			<div
				class="h-full rounded-full bg-gradient-to-r from-teal-600 to-emerald-500 transition-all duration-300 ease-out"
				style="width: {progressPercent}%"
			></div>
		</div>

		<span class="shrink-0 text-[11px] font-extrabold text-zinc-400 tabular-nums">
			{step}/{TOTAL_STEPS}
		</span>
	</div>

	<!-- Kutu + Friendly Speech Bubble -->
	{#if step === TOTAL_STEPS}
		<div class="flex flex-col items-center gap-2 pt-1 text-center">
			<Mascot mood={mascotMood} size="lg" label="Kutu" />
			<div class="relative w-full rounded-2xl border-2 border-zinc-200 bg-white px-4 py-3 shadow-2xs">
				<div
					class="absolute -top-2 left-1/2 h-3 w-3 -translate-x-1/2 rotate-45 border-t-2 border-l-2 border-zinc-200 bg-white"
					aria-hidden="true"
				></div>
				<p class="relative text-sm font-extrabold leading-snug text-zinc-900">
					{kutuPrompt}
				</p>
			</div>
		</div>
	{:else}
		<div class="flex items-center gap-3 pt-1">
			<div class="shrink-0">
				<Mascot mood={mascotMood} size="md" label="Kutu" />
			</div>
			<div class="relative flex-1 rounded-2xl border-2 border-zinc-200 bg-white px-4 py-3.5 shadow-2xs">
				<div
					class="absolute top-1/2 -left-2 h-3 w-3 -translate-y-1/2 rotate-45 border-b-2 border-l-2 border-zinc-200 bg-white"
					aria-hidden="true"
				></div>
				<p class="relative text-sm font-extrabold leading-snug text-zinc-900">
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
		class="relative rounded-3xl border border-zinc-200/90 bg-white p-5 shadow-sm sm:p-6"
	>
		<!-- Always-present hidden form values across all steps -->
		<input type="hidden" name="userName" value={userName} />
		<input type="hidden" name="timezone" value={timezone} />
		<input type="hidden" name="maxConcurrentBooks" value={maxConcurrentBooks} />
		<input type="hidden" name="targetBooks" value={targetBooks} />
		<input type="hidden" name="targetPages" value={targetPages} />
		<input type="hidden" name="preferredDays" value={preferredDays.join(',')} />
		<input type="hidden" name="dailyPagesTarget" value={dailyPagesTarget} />
		<input
			type="hidden"
			name="selectedCatalogBookId"
			value={bookMode === 'catalog' ? selectedCatalogBookId : ''}
		/>
		<input type="hidden" name="firstBookTitle" value={bookMode === 'custom' ? firstBookTitle : ''} />
		<input type="hidden" name="firstBookAuthor" value={bookMode === 'custom' ? firstBookAuthor : ''} />
		<input type="hidden" name="firstBookGenre" value={bookMode === 'custom' ? firstBookGenre : ''} />
		<input type="hidden" name="firstBookPages" value={bookMode === 'custom' ? firstBookPages : ''} />
		<input type="hidden" name="firstBookCurrentPage" value={activeFirstBook ? firstBookCurrentPage : '0'} />

		{#if form?.error}
			<div class="mb-4 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
				<Icon name="alert-triangle" class="h-4 w-4 shrink-0" />
				<span>{form.error}</span>
			</div>
		{/if}

		{#key step}
			<div in:fly={{ x: direction * 22, duration: 200 }} class="space-y-4">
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
								class="w-full rounded-2xl border-2 border-zinc-200 bg-zinc-50 px-4 py-3.5 text-base font-extrabold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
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

				<!-- STEP 2: CONCURRENT BOOKS -->
				{:else if step === 2}
					<div class="space-y-2.5">
						{#each concurrentOptions as opt (opt.count)}
							{@const selected = maxConcurrentBooks === opt.count}
							<button
								type="button"
								onclick={() => (maxConcurrentBooks = opt.count)}
								class="flex w-full items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3.5 text-left transition-all {selected
									? 'border-accent bg-accent-subtle text-accent-text shadow-2xs'
									: 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50'}"
							>
								<div class="min-w-0">
									<div class="flex items-center gap-2">
										<span class="text-sm font-black">{opt.title}</span>
										{#if opt.badge}
											<span class="rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-extrabold text-white">
												{opt.badge}
											</span>
										{/if}
									</div>
									<p class="mt-0.5 text-xs font-medium opacity-75">{opt.desc}</p>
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
					</div>

				<!-- STEP 3: ANNUAL GOAL -->
				{:else if step === 3}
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
								class="flex w-full items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3.5 text-left transition-all {selected
									? 'border-accent bg-accent-subtle text-accent-text shadow-2xs'
									: 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50'}"
							>
								<div class="min-w-0">
									<div class="flex items-center gap-2">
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

				<!-- STEP 4: PREFERRED READING DAYS -->
				{:else if step === 4}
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
									class="flex flex-col items-center justify-center rounded-2xl border-2 py-3 text-xs font-extrabold transition-all {active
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

				<!-- STEP 5: DAILY PACE -->
				{:else if step === 5}
					<div class="space-y-2.5">
						{#each paceOptions as opt (opt.pages)}
							{@const selected = dailyPagesTarget === opt.pages}
							<button
								type="button"
								onclick={() => (dailyPagesTarget = opt.pages)}
								class="flex w-full items-center justify-between gap-3 rounded-2xl border-2 px-4 py-3.5 text-left transition-all {selected
									? 'border-accent bg-accent-subtle text-accent-text shadow-2xs'
									: 'border-zinc-200 bg-white text-zinc-800 hover:border-zinc-300 hover:bg-zinc-50'}"
							>
								<div class="min-w-0">
									<div class="flex items-center gap-2">
										<span class="text-sm font-black">{opt.label}</span>
										{#if opt.badge}
											<span class="rounded-md bg-accent px-1.5 py-0.5 text-[10px] font-extrabold text-white">
												{opt.badge}
											</span>
										{/if}
									</div>
									<p class="mt-0.5 text-xs font-medium opacity-75">{opt.hint}</p>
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

						<div class="rounded-xl bg-zinc-50 px-3.5 py-2 text-center text-xs font-bold text-zinc-500">
							{t(
								lang,
								`Estimasi mingguan: ~${dailyPagesTarget * preferredDays.length} halaman / minggu`,
								`Weekly estimate: ~${dailyPagesTarget * preferredDays.length} pages / week`
							)}
						</div>
					</div>

				<!-- STEP 6: OPTIONAL FIRST BOOK -->
				{:else if step === 6}
					<div class="space-y-3.5">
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
									{t(lang, 'Ketik Sendiri', 'Type My Own')}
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
									placeholder={t(lang, 'Cari buku terverifikasi...', 'Search verified books...')}
									class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 py-2 pr-3 pl-9 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
								/>
							</div>

							<div class="max-h-52 space-y-2 overflow-y-auto pr-0.5">
								{#if filteredCatalog.length === 0}
									<div class="rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 p-4 text-center space-y-1.5">
										<p class="text-xs font-bold text-zinc-500">
											{t(lang, 'Tidak ditemukan di katalog terverifikasi.', 'Not found in verified catalog.')}
										</p>
										<button
											type="button"
											onclick={() => {
												firstBookTitle = catalogQuery.trim();
												bookMode = 'custom';
											}}
											class="inline-flex items-center gap-1 text-xs font-extrabold text-accent hover:underline"
										>
											<span>{t(lang, 'Ketik sendiri bukumu', 'Type your own book instead')}</span>
											<Icon name="arrow-right" class="h-3.5 w-3.5" />
										</button>
									</div>
								{:else}
									{#each filteredCatalog as item (item.bookId)}
										{@const picked = selectedCatalogBookId === item.bookId}
										<button
											type="button"
											onclick={() => pickCatalogBook(item.bookId)}
											class="flex w-full items-center gap-3 rounded-2xl border-2 p-2.5 text-left transition {picked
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
							<div class="space-y-2.5">
								<input
									type="text"
									bind:value={firstBookTitle}
									placeholder={t(lang, 'Judul buku (mis. Filosofi Teras)', 'Book title (e.g. Atomic Habits)')}
									class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3.5 py-2.5 text-sm font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
								/>
								<div class="grid grid-cols-2 gap-2">
									<input
										type="text"
										bind:value={firstBookAuthor}
										placeholder={t(lang, 'Penulis', 'Author')}
										class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
									/>
									<input
										type="number"
										min="1"
										bind:value={firstBookPages}
										placeholder={t(lang, 'Total halaman', 'Total pages')}
										class="w-full rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold text-zinc-900 focus:border-accent focus:bg-white focus:outline-none"
									/>
								</div>
								<GenreSelect bind:value={firstBookGenre} {genres} {lang} />
							</div>
						{/if}

						{#if activeFirstBook}
							<label class="flex items-center justify-between gap-3 rounded-xl border border-zinc-200 bg-zinc-50 px-3.5 py-2.5">
								<span class="text-xs font-bold text-zinc-600">
									{t(lang, 'Sudah sampai halaman berapa?', 'Current page? (0 if starting)')}
								</span>
								<input
									type="number"
									min="0"
									max={Math.max(0, activeFirstBook.totalPages - 1)}
									bind:value={firstBookCurrentPage}
									class="w-20 rounded-lg border-2 border-zinc-200 bg-white px-2.5 py-1 text-center text-xs font-extrabold text-zinc-900 focus:border-accent focus:outline-none"
								/>
							</label>
						{/if}
					</div>

				<!-- STEP 7: SUMMARY PAYOFF -->
				{:else}
					<div class="relative space-y-4">
						<ConfettiBurst active={true} />

						<div class="grid grid-cols-2 gap-2.5">
							<div class="rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5">
								<span class="inline-flex items-center gap-1 text-[10px] font-extrabold text-zinc-400 uppercase">
									<Icon name="trophy" class="h-3.5 w-3.5 text-reward" />
									{t(lang, `Target ${data.currentYear}`, `${data.currentYear} Goal`)}
								</span>
								<div class="mt-1 text-base font-black text-zinc-900">
									{targetBooks} {t(lang, 'buku', 'books')}
								</div>
								<div class="text-[11px] font-semibold text-zinc-500">
									{targetPages.toLocaleString(lang === 'id' ? 'id-ID' : 'en-US')} {t(lang, 'hlm/tahun', 'pages/yr')}
								</div>
							</div>

							<div class="rounded-2xl border border-zinc-200 bg-zinc-50 p-3.5">
								<span class="inline-flex items-center gap-1 text-[10px] font-extrabold text-zinc-400 uppercase">
									<Icon name="calendar" class="h-3.5 w-3.5 text-accent" />
									{t(lang, 'Ritme Baca', 'Reading Rhythm')}
								</span>
								<div class="mt-1 text-base font-black text-zinc-900">
									{dailyPagesTarget} {t(lang, 'hlm/hari', 'pg/day')}
								</div>
								<div class="text-[11px] font-semibold text-zinc-500">
									{preferredDays.length} {t(lang, 'hari/minggu', 'days/week')} · {t(lang, 'maks', 'max')} {maxConcurrentBooks}
								</div>
							</div>
						</div>

						{#if activeFirstBook && projectedFinishInfo}
							<div class="rounded-2xl border-2 border-teal-200 bg-teal-50/70 p-4 space-y-3">
								<div class="flex items-center gap-3">
									<BookCover
										title={activeFirstBook.title}
										author={activeFirstBook.author}
										genre={activeFirstBook.genre}
										size="sm"
									/>
									<div class="min-w-0 flex-1">
										<span class="text-[10px] font-extrabold tracking-wider text-teal-700 uppercase">
											{t(lang, 'Jadwal Buku Pertamamu', 'Your First Reading Schedule')}
										</span>
										<div class="truncate text-sm font-black text-zinc-900">{activeFirstBook.title}</div>
										<div class="truncate text-xs font-semibold text-zinc-500">
											{projectedFinishInfo.remaining} {t(lang, 'halaman tersisa', 'pages left')}
										</div>
									</div>
								</div>

								<div class="flex items-center justify-between rounded-xl bg-white px-3.5 py-2.5 text-xs">
									<span class="font-bold text-zinc-500">
										{t(lang, 'Estimasi tuntas', 'Target finish')}
									</span>
									<span class="font-black text-teal-800">
										{projectedFinishInfo.formattedDate}
									</span>
								</div>
							</div>
						{:else}
							<div class="rounded-2xl border border-dashed border-zinc-200 bg-zinc-50 px-4 py-3 text-center text-xs font-semibold text-zinc-500">
								{t(
									lang,
									'Kamu bisa menambahkan buku pertamamu kapan saja dari Jurnal atau Katalog.',
									'You can add your first book anytime from your Journal or Catalog.'
								)}
							</div>
						{/if}
					</div>
				{/if}
			</div>
		{/key}

		<!-- Bottom Action Row -->
		<div class="mt-6 space-y-2.5">
			{#if step < TOTAL_STEPS}
				<button
					type="button"
					disabled={!canProceed}
					onclick={nextStep}
					class="btn-tactile flex min-h-[48px] w-full items-center justify-center gap-2 rounded-2xl border-teal-900 bg-accent px-4 py-3 text-sm font-extrabold text-white hover:bg-accent-hover disabled:opacity-45"
				>
					<span>
						{step === 6 && !activeFirstBook
							? t(lang, 'Lanjut tanpa buku dulu', 'Continue without a book')
							: t(lang, 'Lanjut', 'Continue')}
					</span>
					<Icon name="arrow-right" class="h-4 w-4" />
				</button>

				{#if step === 6 && activeFirstBook}
					<button
						type="button"
						onclick={skipFirstBook}
						class="w-full py-1 text-center text-xs font-bold text-zinc-400 hover:text-zinc-600"
					>
						{t(lang, 'Lewati langkah ini', 'Skip this step')}
					</button>
				{/if}
			{:else}
				<button
					type="submit"
					disabled={submitting}
					class="btn-tactile flex min-h-[50px] w-full items-center justify-center gap-2 rounded-2xl border-teal-900 bg-accent px-4 py-3 text-sm font-extrabold text-white shadow-sm hover:bg-accent-hover disabled:opacity-60"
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
