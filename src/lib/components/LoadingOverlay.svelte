<script lang="ts">
	import { fade, scale } from 'svelte/transition';
	import { navigating } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import Mascot from './Mascot.svelte';

	interface Props {
		/** When explicitly set, overrides automatic SvelteKit route-navigation detection. */
		active?: boolean;
		lang?: Lang;
		isAdmin?: boolean;
		message?: string;
		/** Delay (ms) before showing full-screen card during automatic route loads to avoid flicker. */
		delayMs?: number;
	}

	let {
		active,
		lang = 'id',
		isAdmin = false,
		message,
		delayMs = 220
	}: Props = $props();

	let showDelayedOverlay = $state(false);

	let isNavigating = $derived(active === undefined ? navigating.to !== null : active);
	let targetPath = $derived(navigating.to?.url.pathname ?? '');
	let effectiveAdmin = $derived(isAdmin || targetPath.startsWith('/admin'));

	$effect(() => {
		if (active !== undefined) {
			showDelayedOverlay = active;
			return;
		}
		if (!isNavigating) {
			showDelayedOverlay = false;
			return;
		}
		const timer = setTimeout(() => {
			showDelayedOverlay = true;
		}, delayMs);
		return () => clearTimeout(timer);
	});

	let displayMessage = $derived.by(() => {
		if (message) return message;
		if (targetPath === '/') return t(lang, 'Membuka beranda bacamu...', 'Opening your reading home...');
		if (targetPath.startsWith('/shelf')) return t(lang, 'Menyiapkan rak bukumu...', 'Opening your bookshelf...');
		if (targetPath.startsWith('/ai')) return t(lang, 'Menghubungkan Kutu AI...', 'Opening Kutu AI...');
		if (targetPath.startsWith('/planner')) return t(lang, 'Memuat kalender & jadwal baca...', 'Loading calendar & reading schedule...');
		if (targetPath.startsWith('/books/')) return t(lang, 'Membuka jurnal buku...', 'Opening book journal...');
		if (targetPath.startsWith('/catalog')) return t(lang, 'Menjelajahi katalog buku...', 'Browsing book catalog...');
		if (targetPath.startsWith('/sobat')) return t(lang, 'Memuat kabar sobat baca...', 'Loading your reading circle...');
		if (targetPath.startsWith('/profile')) return t(lang, 'Memuat profil & lencana...', 'Loading profile & badges...');
		if (targetPath.startsWith('/settings')) return t(lang, 'Membuka pengaturan...', 'Opening settings...');
		if (targetPath.startsWith('/onboarding')) return t(lang, 'Menyiapkan panduan awal...', 'Preparing onboarding...');
		if (targetPath.startsWith('/admin')) return t(lang, 'Memuat panel moderator...', 'Loading moderator console...');
		return t(lang, 'Memuat halaman...', 'Loading page...');
	});
</script>

<!-- Instant slim top progress bar on any route load -->
{#if isNavigating}
	<div
		class="pointer-events-none fixed inset-x-0 top-0 z-50 h-1 overflow-hidden bg-teal-900/10"
		aria-hidden="true"
	>
		<div class="kb-progress-indeterminate h-full w-1/2 rounded-r-full bg-gradient-to-r from-teal-600 via-emerald-500 to-teal-400"></div>
	</div>
{/if}

<!-- Full-screen loading card (immediate for explicit actions, 220ms-debounced for route loads) -->
{#if showDelayedOverlay}
	<div
		role="status"
		aria-live="polite"
		transition:fade={{ duration: 150 }}
		class="fixed inset-0 z-50 flex items-center justify-center p-4 {effectiveAdmin
			? 'bg-slate-900/35 backdrop-blur-[2px]'
			: 'bg-[#f6f8f7]/82 backdrop-blur-xs'}"
	>
		<div
			in:scale={{ start: 0.94, duration: 160 }}
			class="flex w-full max-w-xs flex-col items-center gap-3.5 rounded-3xl border-2 px-6 py-6 text-center shadow-xl {effectiveAdmin
				? 'border-slate-700 bg-slate-900 text-white'
				: 'border-zinc-200/90 bg-white text-zinc-900'}"
		>
			{#if effectiveAdmin}
				<div class="relative flex h-14 w-14 items-center justify-center">
					<span class="absolute inset-0 animate-spin rounded-full border-3 border-slate-700 border-t-teal-400"></span>
					<img src="/brand/logo-mark-white.svg" alt="Kutubuku" class="h-7 w-7" />
				</div>
			{:else}
				<Mascot
					mood="reading"
					size="md"
					interactive={false}
					label={t(lang, 'Kutu sedang memuat', 'Kutu loading')}
				/>
			{/if}

			<div class="space-y-1">
				<p class="text-sm font-black tracking-tight {effectiveAdmin ? 'text-white' : 'text-zinc-900'}">
					{displayMessage}
				</p>
				<p class="text-[11px] font-semibold {effectiveAdmin ? 'text-slate-400' : 'text-zinc-400'}">
					{t(lang, 'Sebentar ya...', 'Just a moment...')}
				</p>
			</div>

			<div class="h-1.5 w-32 overflow-hidden rounded-full {effectiveAdmin ? 'bg-slate-800' : 'bg-zinc-100'}">
				<div class="kb-progress-indeterminate h-full w-1/2 rounded-full bg-gradient-to-r from-teal-600 to-emerald-500"></div>
			</div>
		</div>
	</div>
{/if}
