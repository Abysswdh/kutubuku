<script lang="ts">
	import type { Snippet } from 'svelte';
	import { fade, scale } from 'svelte/transition';
	import Icon from './Icon.svelte';

	interface Props {
		open: boolean;
		title: string;
		subtitle?: string;
		maxWidthClass?: string;
		tone?: 'default' | 'ai';
		onClose: () => void;
		children: Snippet;
	}

	let {
		open,
		title,
		subtitle,
		maxWidthClass = 'max-w-lg',
		tone = 'default',
		onClose,
		children
	}: Props = $props();

	function handleKeydown(e: KeyboardEvent) {
		if (open && e.key === 'Escape') {
			onClose();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<div
		class="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-4"
		role="dialog"
		aria-modal="true"
		aria-labelledby="kb-modal-title"
	>
		<!-- Blurred Backdrop -->
		<button
			type="button"
			aria-label="Close modal"
			onclick={onClose}
			transition:fade={{ duration: 150 }}
			class="fixed inset-0 bg-zinc-950/45 backdrop-blur-xs"
		></button>

		<!-- Modal Panel (overflow-visible inside scrolling body wrapper so dropdowns stay crisp) -->
		<div
			in:scale={{ start: 0.95, duration: 170 }}
			out:fade={{ duration: 120 }}
			class="relative z-10 flex max-h-[88dvh] w-full flex-col rounded-t-3xl border bg-white shadow-2xl sm:rounded-3xl {maxWidthClass} {tone === 'ai'
				? 'border-ai-muted'
				: 'border-zinc-200/90'}"
		>
			<div
				class="flex shrink-0 items-start justify-between gap-3 border-b px-5 py-4 {tone === 'ai'
					? 'border-ai-muted bg-ai-subtle/60 rounded-t-3xl'
					: 'border-zinc-100'}"
			>
				<div class="min-w-0">
					<h2
						id="kb-modal-title"
						class="text-base font-black tracking-tight {tone === 'ai' ? 'text-ai-text' : 'text-zinc-900'}"
					>
						{title}
					</h2>
					{#if subtitle}
						<p class="mt-0.5 text-xs font-medium {tone === 'ai' ? 'text-ai-text/70' : 'text-zinc-500'}">
							{subtitle}
						</p>
					{/if}
				</div>
				<button
					type="button"
					onclick={onClose}
					aria-label="Close"
					class="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-zinc-400 transition hover:bg-zinc-100 hover:text-zinc-700"
				>
					<Icon name="x" class="h-4 w-4" />
				</button>
			</div>

			<div class="overflow-y-auto p-5">
				{@render children()}
			</div>
		</div>
	</div>
{/if}
