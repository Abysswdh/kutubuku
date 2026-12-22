<script lang="ts">
	import { t, type Lang } from '$lib/i18n';
	import Icon, { type IconName } from '$lib/components/Icon.svelte';

	interface Props {
		currentPath?: string;
		currentUserId?: string;
		lang?: Lang;
	}

	let { currentPath = '/', currentUserId, lang = 'id' }: Props = $props();

	let showMore = $state(false);

	$effect(() => {
		currentPath;
		showMore = false;
	});

	function handleWindowKeydown(e: KeyboardEvent) {
		if (showMore && e.key === 'Escape') {
			showMore = false;
		}
	}

	let navItems = $derived<
		{
			id: string;
			icon: IconName;
			label: string;
			href: string;
			isAi?: boolean;
			match: (path: string) => boolean;
		}[]
	>([
		{
			id: 'home',
			icon: 'home',
			label: t(lang, 'Beranda', 'Home'),
			href: '/',
			match: (path) => path === '/'
		},
		{
			id: 'planner',
			icon: 'calendar',
			label: t(lang, 'Jadwal', 'Schedule'),
			href: '/planner',
			match: (path) => path.startsWith('/planner')
		},
		{
			id: 'shelf',
			icon: 'library',
			label: t(lang, 'Rak Buku', 'Bookshelf'),
			href: '/shelf',
			match: (path) =>
				path.startsWith('/shelf') ||
				path.startsWith('/books') ||
				path.startsWith('/catalog')
		},
		{
			id: 'sobat',
			icon: 'users',
			label: 'Sobat',
			href: '/sobat',
			match: (path) => path.startsWith('/sobat')
		},
		{
			id: 'you',
			icon: 'user',
			label: t(lang, 'Kamu', 'You'),
			href: '/profile',
			match: (path) =>
				path.startsWith('/profile') ||
				Boolean(currentUserId && path === `/u/${currentUserId}`)
		},
		{
			id: 'ai',
			icon: 'gemini',
			label: 'Kutu AI',
			href: '/ai',
			isAi: true,
			match: (path) => path.startsWith('/ai')
		},
		{
			id: 'settings',
			icon: 'settings',
			label: t(lang, 'Pengaturan', 'Settings'),
			href: '/settings',
			match: (path) => path.startsWith('/settings')
		}
	]);

	let hasOverflow = $derived(navItems.length > 3);
	let mobilePrimary = $derived(hasOverflow ? navItems.slice(0, 3) : navItems);
	let mobileOverflow = $derived(hasOverflow ? navItems.slice(3) : []);
	let isOverflowActive = $derived(mobileOverflow.some((item) => item.match(currentPath)));
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<!-- Reader Desktop Left Sidebar (lg) & Tablet Rail (md) -->
<aside
	aria-label={t(lang, 'Navigasi Utama', 'Main Sidebar Navigation')}
	class="fixed top-0 bottom-0 left-0 z-40 hidden flex-col border-r border-zinc-200/90 bg-white md:flex md:w-20 md:items-center md:py-6 lg:w-60 lg:items-stretch lg:px-4"
>
	<a
		href="/"
		class="mb-7 flex items-center justify-center rounded-xl px-2 py-1.5 lg:justify-start lg:px-3"
		aria-label="Kutubuku"
	>
		<img src="/brand/logo-mark-teal.svg" alt="Kutubuku" class="h-8 w-8 object-contain lg:hidden" />
		<img src="/brand/logo-full-teal.svg" alt="Kutubuku" class="hidden h-8 w-auto lg:block" />
	</a>

	<nav aria-label={t(lang, 'Menu Utama', 'Primary')} class="flex flex-1 flex-col gap-1.5">
		{#each navItems as item (item.id)}
			{@const isActive = item.match(currentPath)}
			<a
				href={item.href}
				title={item.label}
				aria-label={item.label}
				aria-current={isActive ? 'page' : undefined}
				class="flex h-12 w-12 items-center justify-center rounded-2xl border-2 text-xs font-extrabold tracking-wider uppercase transition-all lg:w-full lg:justify-start lg:gap-3.5 lg:px-4 {isActive
					? item.isAi
						? 'border-ai/30 bg-ai-subtle text-ai shadow-2xs'
						: 'border-accent/25 bg-accent-subtle text-accent shadow-2xs'
					: item.isAi
						? 'border-transparent text-ai/85 hover:bg-ai-subtle/70 hover:text-ai'
						: 'border-transparent text-zinc-500 hover:bg-zinc-100/80 hover:text-zinc-900'}"
			>
				<Icon name={item.icon} class="h-5 w-5 shrink-0" />
				<span class="hidden lg:inline">{item.label}</span>
			</a>
		{/each}
	</nav>
</aside>

<!-- Mobile Overflow Menu Popover -->
{#if showMore && hasOverflow}
	<button
		type="button"
		aria-label={t(lang, 'Tutup menu', 'Close menu')}
		onclick={() => (showMore = false)}
		class="fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px] md:hidden"
	></button>

	<nav
		aria-label={t(lang, 'Menu Lainnya', 'More navigation')}
		class="fixed right-3 bottom-20 z-50 w-52 rounded-2xl border border-zinc-200 bg-white p-2 shadow-xl md:hidden"
	>
		{#each mobileOverflow as item (item.id)}
			{@const isActive = item.match(currentPath)}
			<a
				href={item.href}
				onclick={() => (showMore = false)}
				aria-current={isActive ? 'page' : undefined}
				class="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-extrabold tracking-wider uppercase transition-colors {isActive
					? item.isAi
						? 'bg-ai-subtle text-ai'
						: 'bg-accent-subtle text-accent'
					: item.isAi
						? 'text-ai hover:bg-ai-subtle/70'
						: 'text-zinc-600 hover:bg-zinc-50 hover:text-zinc-900'}"
			>
				<Icon name={item.icon} class="h-5 w-5 shrink-0" />
				<span>{item.label}</span>
			</a>
		{/each}
	</nav>
{/if}

<!-- Mobile Bottom Bar (max 3 primary items + 4th "More / Lainnya" when >3 items) -->
<nav
	aria-label={t(lang, 'Navigasi Bawah', 'Mobile Bottom Navigation')}
	class="fixed right-0 bottom-0 left-0 z-40 flex items-center justify-around border-t border-zinc-200/90 bg-white/95 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur-xs md:hidden"
>
	{#each mobilePrimary as item (item.id)}
		{@const isActive = item.match(currentPath)}
		<a
			href={item.href}
			aria-label={item.label}
			aria-current={isActive ? 'page' : undefined}
			class="flex min-h-[48px] min-w-[56px] flex-col items-center justify-center rounded-xl border-2 px-3 py-1 transition-colors {isActive
				? 'border-accent/25 bg-accent-subtle text-accent'
				: 'border-transparent text-zinc-400 hover:text-zinc-700'}"
		>
			<Icon name={item.icon} class="h-5 w-5" />
			<span class="mt-0.5 text-[10px] font-bold">{item.label}</span>
		</a>
	{/each}

	{#if hasOverflow}
		<button
			type="button"
			onclick={() => (showMore = !showMore)}
			aria-expanded={showMore}
			aria-label={t(lang, 'Lainnya', 'More')}
			class="flex min-h-[48px] min-w-[56px] flex-col items-center justify-center rounded-xl border-2 px-3 py-1 transition-colors {showMore || isOverflowActive
				? 'border-accent/25 bg-accent-subtle text-accent'
				: 'border-transparent text-zinc-400 hover:text-zinc-700'}"
		>
			<svg class="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
				<circle cx="5" cy="12" r="2" />
				<circle cx="12" cy="12" r="2" />
				<circle cx="19" cy="12" r="2" />
			</svg>
			<span class="mt-0.5 text-[10px] font-bold">{t(lang, 'Lainnya', 'More')}</span>
		</button>
	{/if}
</nav>
