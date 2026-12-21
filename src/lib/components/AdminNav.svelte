<script lang="ts">
	import { t, type Lang } from '$lib/i18n';
	import Icon, { type IconName } from '$lib/components/Icon.svelte';

	interface Props {
		currentPath?: string;
		currentSearch?: string;
		lang?: Lang;
		pendingCount?: number;
		defaultAdminTab?: string;
		userName?: string;
		userEmail?: string;
	}

	let {
		currentPath = '/admin',
		currentSearch = '',
		lang = 'id',
		pendingCount = 0,
		defaultAdminTab = 'queue',
		userName = '',
		userEmail = ''
	}: Props = $props();

	let showMore = $state(false);

	$effect(() => {
		currentPath;
		currentSearch;
		showMore = false;
	});

	function handleWindowKeydown(e: KeyboardEvent) {
		if (showMore && e.key === 'Escape') {
			showMore = false;
		}
	}

	function resolveActiveAdminTab(search: string): string {
		const raw = new URLSearchParams(search).get('tab');
		if (raw === 'queue' || raw === 'catalog' || raw === 'users' || raw === 'badges') {
			return raw;
		}
		return defaultAdminTab === 'catalog' || defaultAdminTab === 'users' || defaultAdminTab === 'badges'
			? defaultAdminTab
			: 'queue';
	}

	let adminNavItems = $derived<
		{
			id: string;
			icon: IconName;
			label: string;
			href: string;
			match: (path: string, search: string) => boolean;
		}[]
	>([
		{
			id: 'queue',
			icon: 'inbox',
			label: t(lang, 'Antrean', 'Queue'),
			href: '/admin?tab=queue',
			match: (path, search) => path === '/admin' && resolveActiveAdminTab(search) === 'queue'
		},
		{
			id: 'catalog',
			icon: 'library',
			label: t(lang, 'Katalog', 'Catalog'),
			href: '/admin?tab=catalog',
			match: (path, search) => path === '/admin' && resolveActiveAdminTab(search) === 'catalog'
		},
		{
			id: 'users',
			icon: 'users',
			label: t(lang, 'Pengguna', 'Users'),
			href: '/admin?tab=users',
			match: (path, search) =>
				(path === '/admin' && resolveActiveAdminTab(search) === 'users') ||
				path.startsWith('/u/')
		},
		{
			id: 'badges',
			icon: 'award',
			label: t(lang, 'Lencana', 'Badges'),
			href: '/admin?tab=badges',
			match: (path, search) => path === '/admin' && resolveActiveAdminTab(search) === 'badges'
		},
		{
			id: 'settings',
			icon: 'settings',
			label: t(lang, 'Pengaturan', 'Settings'),
			href: '/admin/settings',
			match: (path) => path.startsWith('/admin/settings')
		}
	]);

	let mobilePrimary = $derived(adminNavItems.slice(0, 3));
	let mobileOverflow = $derived(adminNavItems.slice(3));
	let isOverflowActive = $derived(
		mobileOverflow.some((item) => item.match(currentPath, currentSearch))
	);
</script>

<svelte:window onkeydown={handleWindowKeydown} />

<!-- Dedicated Dark-Slate Admin Backoffice Sidebar (Desktop & Tablet) -->
<aside
	aria-label={t(lang, 'Navigasi Konsol Admin', 'Admin Backoffice Navigation')}
	class="fixed top-0 bottom-0 left-0 z-40 hidden flex-col border-r border-slate-800 bg-slate-900 text-slate-200 md:flex md:w-20 md:items-center md:py-6 lg:w-64 lg:items-stretch lg:px-4"
>
	<div class="mb-7 flex items-center justify-center lg:justify-between lg:px-2">
		<a
			href="/admin"
			class="flex items-center rounded-xl"
			aria-label="Kutubuku Admin"
		>
			<img src="/brand/logo-mark-white.svg" alt="Kutubuku" class="h-8 w-8 object-contain lg:hidden" />
			<img src="/brand/logo-full-white.svg" alt="Kutubuku" class="hidden h-7 w-auto lg:block" />
		</a>
		<span class="hidden rounded-md border border-teal-400/30 bg-teal-500/15 px-2 py-0.5 text-[10px] font-extrabold tracking-wider text-teal-300 uppercase lg:inline-block">
			Admin
		</span>
	</div>

	<div class="mb-2 hidden px-2 text-[10px] font-extrabold tracking-widest text-slate-500 uppercase lg:block">
		{t(lang, 'Panel Moderator', 'Moderator Console')}
	</div>

	<nav aria-label={t(lang, 'Menu Admin', 'Admin Menu')} class="flex flex-1 flex-col gap-1.5">
		{#each adminNavItems as item (item.id)}
			{@const isActive = item.match(currentPath, currentSearch)}
			<a
				href={item.href}
				title={item.label}
				aria-label={item.label}
				aria-current={isActive ? 'page' : undefined}
				class="relative flex h-11 w-11 items-center justify-center rounded-xl text-xs font-extrabold tracking-wide transition-colors lg:w-full lg:justify-start lg:gap-3 lg:px-3.5 {isActive
					? 'bg-teal-500/20 text-teal-300 ring-1 ring-inset ring-teal-400/30'
					: 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'}"
			>
				<Icon name={item.icon} class="h-5 w-5 shrink-0" />
				<span class="hidden lg:inline">{item.label}</span>
				{#if item.id === 'queue' && pendingCount > 0}
					<span class="ml-auto hidden rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-black text-slate-950 lg:inline-flex">
						{pendingCount}
					</span>
					<span class="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-amber-400 lg:hidden" aria-hidden="true"></span>
				{/if}
			</a>
		{/each}
	</nav>

	<div class="mt-4 border-t border-slate-800 pt-4">
		{#if userName}
			<div class="mb-3 hidden px-2 lg:block">
				<div class="truncate text-xs font-extrabold text-white">{userName}</div>
				{#if userEmail}
					<div class="truncate text-[11px] font-medium text-slate-400">{userEmail}</div>
				{/if}
			</div>
		{/if}
		<form method="POST" action="/auth/logout">
			<button
				type="submit"
				title={t(lang, 'Keluar', 'Sign Out')}
				aria-label={t(lang, 'Keluar', 'Sign Out')}
				class="flex h-10 w-11 items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/70 text-xs font-extrabold text-slate-300 transition hover:border-red-500/40 hover:bg-red-500/15 hover:text-red-300 lg:w-full lg:px-3"
			>
				<Icon name="log-out" class="h-4 w-4 shrink-0" />
				<span class="hidden lg:inline">{t(lang, 'Keluar', 'Sign Out')}</span>
			</button>
		</form>
	</div>
</aside>

<!-- Mobile Overflow Menu Popover -->
{#if showMore}
	<button
		type="button"
		aria-label={t(lang, 'Tutup menu', 'Close menu')}
		onclick={() => (showMore = false)}
		class="fixed inset-0 z-40 bg-black/40 md:hidden"
	></button>

	<nav
		aria-label={t(lang, 'Menu Admin Lainnya', 'More admin navigation')}
		class="fixed right-3 bottom-20 z-50 w-52 rounded-2xl border border-slate-700 bg-slate-900 p-2 shadow-xl md:hidden"
	>
		{#each mobileOverflow as item (item.id)}
			{@const isActive = item.match(currentPath, currentSearch)}
			<a
				href={item.href}
				onclick={() => (showMore = false)}
				aria-current={isActive ? 'page' : undefined}
				class="flex items-center gap-3 rounded-xl px-3.5 py-2.5 text-xs font-extrabold tracking-wide transition-colors {isActive
					? 'bg-teal-500/20 text-teal-300'
					: 'text-slate-300 hover:bg-slate-800 hover:text-white'}"
			>
				<Icon name={item.icon} class="h-4 w-4 shrink-0" />
				<span>{item.label}</span>
			</a>
		{/each}
	</nav>
{/if}

<!-- Mobile Bottom Bar (Dark Slate Admin) -->
<nav
	aria-label={t(lang, 'Navigasi Bawah Admin', 'Mobile Admin Navigation')}
	class="fixed right-0 bottom-0 left-0 z-40 flex items-center justify-around border-t border-slate-800 bg-slate-900 px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] md:hidden"
>
	{#each mobilePrimary as item (item.id)}
		{@const isActive = item.match(currentPath, currentSearch)}
		<a
			href={item.href}
			aria-label={item.label}
			aria-current={isActive ? 'page' : undefined}
			class="relative flex min-h-[48px] min-w-[56px] flex-col items-center justify-center rounded-xl px-3 py-1 transition-colors {isActive
				? 'bg-teal-500/20 text-teal-300'
				: 'text-slate-400 hover:text-slate-100'}"
		>
			<Icon name={item.icon} class="h-5 w-5" />
			<span class="mt-0.5 text-[10px] font-bold">{item.label}</span>
			{#if item.id === 'queue' && pendingCount > 0}
				<span class="absolute top-1 right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-500 px-1 text-[9px] font-black text-slate-950">
					{pendingCount}
				</span>
			{/if}
		</a>
	{/each}

	<button
		type="button"
		onclick={() => (showMore = !showMore)}
		aria-expanded={showMore}
		aria-label={t(lang, 'Lainnya', 'More')}
		class="flex min-h-[48px] min-w-[56px] flex-col items-center justify-center rounded-xl px-3 py-1 transition-colors {showMore || isOverflowActive
			? 'bg-teal-500/20 text-teal-300'
			: 'text-slate-400 hover:text-slate-100'}"
	>
		<svg class="h-5 w-5" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
			<circle cx="5" cy="12" r="2" />
			<circle cx="12" cy="12" r="2" />
			<circle cx="19" cy="12" r="2" />
		</svg>
		<span class="mt-0.5 text-[10px] font-bold">{t(lang, 'Lainnya', 'More')}</span>
	</button>
</nav>
