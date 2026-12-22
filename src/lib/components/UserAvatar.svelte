<script lang="ts">
	import { getAvatarOption, normalizeAvatar, type AvatarId } from '$lib/avatar';
	import Mascot from './Mascot.svelte';

	interface Props {
		avatar?: AvatarId | string | null;
		userName?: string | null;
		size?: 'sm' | 'md' | 'lg';
		variant?: 'light' | 'dark';
		class?: string;
	}

	let {
		avatar = 'reading',
		userName = 'Reader',
		size = 'md',
		variant = 'light',
		class: cls = ''
	}: Props = $props();

	let resolved = $derived(normalizeAvatar(avatar));
	let option = $derived(getAvatarOption(resolved));

	let initials = $derived(
		(userName ?? 'Reader')
			.split(/\s+/)
			.filter(Boolean)
			.slice(0, 2)
			.map((p) => p[0]?.toUpperCase() ?? '')
			.join('') || 'KB'
	);

	let boxClass = $derived(
		size === 'sm'
			? 'h-10 w-10 rounded-xl text-xs'
			: size === 'lg'
				? 'h-16 w-16 rounded-2xl text-xl'
				: 'h-14 w-14 rounded-2xl text-lg'
	);
</script>

{#if resolved === 'initials'}
	<div
		class="flex shrink-0 items-center justify-center font-black {boxClass} {variant === 'dark'
			? 'bg-white/15 text-white ring-1 ring-white/25'
			: 'bg-accent-subtle text-accent-text ring-1 ring-accent/20'} {cls}"
	>
		{initials}
	</div>
{:else}
	<div
		class="flex shrink-0 items-end justify-center overflow-hidden pt-1 {boxClass} {variant === 'dark'
			? 'bg-white/95 ring-2 ring-white/35 shadow-sm'
			: `${option.bgClass} ring-1 ring-zinc-200/90`} {cls}"
	>
		<Mascot
			mood={resolved}
			size="sm"
			headOnly={true}
			animated={false}
			interactive={false}
			class="h-[92%] w-[92%]"
			label={option.labelId}
		/>
	</div>
{/if}
