<script lang="ts">
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import Icon from '$lib/components/Icon.svelte';
	import Mascot from '$lib/components/Mascot.svelte';

	let lang = $derived<Lang>(page.data?.lang === 'en' ? 'en' : 'id');
	let isAdmin = $derived(page.data?.user?.role === 'admin');
	let status = $derived(page.status);
	let errorMessage = $derived(page.error?.message);

	let heading = $derived(
		status === 404
			? t(lang, 'Halaman tidak ditemukan', 'Page not found')
			: t(lang, 'Terjadi kesalahan', 'Something went wrong')
	);

	let fallbackDesc = $derived(
		status === 404
			? t(
					lang,
					'Tautan yang kamu buka mungkin sudah dipindahkan atau tidak tersedia.',
					'The link you followed may have been moved or does not exist.'
				)
			: t(
					lang,
					'Kutu sedang membereskan raknya. Coba kembali ke halaman utama sebentar lagi.',
					'Please return to the home page and try again in a moment.'
				)
	);
</script>

<svelte:head>
	<title>{status} | Kutubuku</title>
</svelte:head>

<div class="mx-auto flex min-h-[65dvh] max-w-md flex-col items-center justify-center px-4 text-center">
	<div class="w-full rounded-3xl border border-zinc-200/90 bg-white p-8 shadow-sm space-y-5">
		{#if !isAdmin}
			<div class="mx-auto flex justify-center">
				<Mascot
					mood="thinking"
					size="lg"
					label={t(lang, 'Kutu mencari halaman', 'Kutu looking for the page')}
				/>
			</div>
		{:else}
			<div class="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-100 text-slate-600">
				<Icon name="alert-triangle" class="h-7 w-7" />
			</div>
		{/if}

		<div class="space-y-1.5">
			<span class="inline-block rounded-full bg-zinc-100 px-3 py-1 text-xs font-black tracking-wider text-zinc-500">
				{status}
			</span>
			<h1 class="text-xl font-black tracking-tight text-zinc-900">{heading}</h1>
			<p class="text-xs font-medium leading-relaxed text-zinc-500">
				{errorMessage || fallbackDesc}
			</p>
		</div>

		<div class="pt-1">
			<a
				href={isAdmin ? '/admin' : '/'}
				class="btn-tactile inline-flex min-h-[44px] items-center justify-center gap-2 rounded-2xl border-teal-900 bg-accent px-5 py-2.5 text-xs font-extrabold text-white shadow-xs hover:bg-accent-hover"
			>
				<Icon name="arrow-left" class="h-4 w-4" />
				<span>
					{isAdmin
						? t(lang, 'Kembali ke Panel Admin', 'Back to Admin Console')
						: t(lang, 'Kembali ke Beranda', 'Back to Home')}
				</span>
			</a>
		</div>
	</div>
</div>
