<script lang="ts">
	interface Props {
		active?: boolean;
	}

	let { active = true }: Props = $props();

	const pieces = [
		{ x: '-54px', y: '-34px', color: '#2dd4bf', delay: '0ms', rot: '-25deg', shape: 'rect' },
		{ x: '-32px', y: '-52px', color: '#f59e0b', delay: '40ms', rot: '18deg', shape: 'circle' },
		{ x: '-10px', y: '-58px', color: '#14b8a6', delay: '20ms', rot: '42deg', shape: 'rect' },
		{ x: '16px', y: '-56px', color: '#fbbf24', delay: '60ms', rot: '-35deg', shape: 'circle' },
		{ x: '38px', y: '-48px', color: '#0f766e', delay: '30ms', rot: '30deg', shape: 'rect' },
		{ x: '56px', y: '-28px', color: '#f59e0b', delay: '70ms', rot: '-18deg', shape: 'circle' },
		{ x: '-44px', y: '-12px', color: '#fcd34d', delay: '90ms', rot: '50deg', shape: 'rect' },
		{ x: '46px', y: '-8px', color: '#5eead4', delay: '80ms', rot: '-40deg', shape: 'rect' }
	];
</script>

{#if active}
	<div class="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
		<div class="absolute top-1/2 left-1/2">
			{#each pieces as p, i (i)}
				<span
					class="confetti-piece absolute block {p.shape === 'circle' ? 'h-2 w-2 rounded-full' : 'h-2 w-2.5 rounded-xs'}"
					style="background-color: {p.color}; --tx: {p.x}; --ty: {p.y}; --rot: {p.rot}; animation-delay: {p.delay};"
				></span>
			{/each}
		</div>
	</div>
{/if}
