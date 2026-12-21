<script lang="ts">
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import Icon from '$lib/components/Icon.svelte';

	interface Props {
		value: number;
		max?: number;
		size?: number;
		strokeWidth?: number;
		label?: string;
		sublabel?: string;
		isCelebratory?: boolean;
		inverted?: boolean;
	}

	let {
		value,
		max = 100,
		size = 96,
		strokeWidth = 8,
		label,
		sublabel,
		isCelebratory = false,
		inverted = false
	}: Props = $props();

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');

	let isCompleted = $derived(max > 0 && value >= max);

	let percentage = $derived(
		max <= 0 ? 0 : Math.min(100, Math.max(0, Math.round((value / max) * 100)))
	);

	let radius = $derived((size - strokeWidth) / 2);
	let circumference = $derived(2 * Math.PI * radius);
	let strokeDashoffset = $derived(circumference - (percentage / 100) * circumference);

	// Ring color changes to warm reward gold when completed, otherwise teal accent (or bright teal on dark surfaces)
	let strokeColor = $derived(
		isCompleted || isCelebratory
			? inverted
				? '#fbbf24'
				: 'var(--color-reward)'
			: inverted
				? '#5eead4'
				: 'var(--color-accent)'
	);
	let trackColor = $derived(inverted ? 'rgba(255, 255, 255, 0.18)' : '#e4e4e7');
</script>

<div
	class="flex flex-col items-center justify-center"
	role="progressbar"
	aria-valuenow={Math.min(value, max)}
	aria-valuemin={0}
	aria-valuemax={max}
	aria-label={label ?? t(lang, 'Progres target harian', 'Daily goal progress')}
>
	<div
		class="relative flex items-center justify-center transition-transform duration-300"
		style="width: {size}px; height: {size}px;"
	>
		<svg
			width={size}
			height={size}
			viewBox="0 0 {size} {size}"
			class="-rotate-90 transform"
			aria-hidden="true"
		>
			<!-- Background Track -->
			<circle
				cx={size / 2}
				cy={size / 2}
				r={radius}
				stroke={trackColor}
				stroke-width={strokeWidth}
				fill="transparent"
			/>
			<!-- Animated Progress Arc -->
			<circle
				cx={size / 2}
				cy={size / 2}
				r={radius}
				stroke={strokeColor}
				stroke-width={strokeWidth}
				stroke-linecap="round"
				stroke-dasharray={circumference}
				stroke-dashoffset={strokeDashoffset}
				fill="transparent"
				class="transition-[stroke-dashoffset,stroke] duration-500 ease-out"
			/>
		</svg>

		<!-- Center Content -->
		<div class="absolute inset-0 flex flex-col items-center justify-center text-center">
			{#if isCompleted}
				<Icon
					name="check"
					class="h-7 w-7 transition-transform duration-300 {inverted ? 'text-amber-300' : 'text-reward'}"
					strokeWidth={3}
				/>
				<span class="mt-0.5 text-[10px] font-black {inverted ? 'text-amber-300' : 'text-reward'}">100%</span>
			{:else}
				<span class="text-xl font-black tracking-tight leading-none {inverted ? 'text-white' : 'text-zinc-900'}">
					{percentage}%
				</span>
				<span class="mt-0.5 text-[10px] font-medium {inverted ? 'text-teal-200/80' : 'text-zinc-400'}">
					{t(lang, 'selesai', 'done')}
				</span>
			{/if}
		</div>
	</div>

	{#if label}
		<span class="mt-2 text-xs font-semibold {inverted ? 'text-white' : 'text-zinc-800'}">{label}</span>
	{/if}
	{#if sublabel}
		<span class="text-[11px] {inverted ? 'text-teal-200/80' : 'text-zinc-500'}">{sublabel}</span>
	{/if}
</div>
