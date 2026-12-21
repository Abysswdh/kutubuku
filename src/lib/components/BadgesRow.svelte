<script lang="ts">
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import Icon, { type IconName } from '$lib/components/Icon.svelte';
	import type { Badge } from '$lib/types';

	interface Props {
		badges: Badge[];
	}

	let { badges }: Props = $props();
	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');

	function resolveBadgeIcon(icon: Badge['icon']): IconName {
		if (icon === 'flame') return 'flame';
		if (icon === 'book') return 'book-open';
		if (icon === 'pages') return 'file-text';
		if (icon === 'target') return 'target';
		return 'star';
	}
</script>

<div class="space-y-2">
	<div class="flex items-center justify-between px-1">
		<h2 class="text-xs font-extrabold tracking-wider text-zinc-700 uppercase">
			{t(lang, 'Lencana & Pencapaian', 'Badges & Milestones')}
		</h2>
		<span class="text-xs font-semibold text-zinc-500">
			{badges.filter((b) => b.isUnlocked).length} / {badges.length} {t(lang, 'Terbuka', 'Unlocked')}
		</span>
	</div>

	<div class="flex gap-2.5 overflow-x-auto pb-1 pt-0.5 no-scrollbar">
		{#each badges as badge (badge.id)}
			<div
				class="flex min-w-[120px] max-w-[135px] shrink-0 flex-col items-center justify-center rounded-2xl border p-3 text-center transition-all {badge.isUnlocked
					? 'border-reward-muted bg-reward-subtle/50 text-reward shadow-2xs'
					: 'border-zinc-200/70 bg-white text-zinc-400'}"
				title="{badge.title}: {badge.description}"
			>
				<div
					class="mb-2 flex h-9 w-9 items-center justify-center rounded-xl transition-colors {badge.isUnlocked
						? 'bg-reward text-white shadow-2xs'
						: 'bg-zinc-100 text-zinc-400'}"
				>
					<Icon name={resolveBadgeIcon(badge.icon)} class="h-5 w-5" />
				</div>

				<span
					class="line-clamp-2 text-[11px] font-bold leading-tight {badge.isUnlocked
						? 'text-zinc-900'
						: 'text-zinc-500'}"
				>
					{badge.title}
				</span>

				<div class="mt-1.5 flex items-center gap-1">
					{#if badge.isUnlocked}
						<span class="inline-flex items-center text-[10px] font-semibold text-reward">
							{t(lang, 'Terbuka', 'Unlocked')}
						</span>
					{:else}
						<span class="inline-flex items-center gap-0.5 text-[10px] text-zinc-400">
							<Icon name="lock" class="h-3 w-3" strokeWidth={2.4} />
							{t(lang, 'Terkunci', 'Locked')}
						</span>
					{/if}
				</div>
			</div>
		{/each}
	</div>
</div>
