<script lang="ts">
	export type MascotMood =
		| 'reading'
		| 'cheering'
		| 'focus'
		| 'thinking'
		| 'excited'
		| 'sleepy'
		| 'waving';

	interface Props {
		mood?: MascotMood;
		size?: 'sm' | 'md' | 'lg' | 'xl';
		class?: string;
		label?: string;
		interactive?: boolean;
	}

	let {
		mood = 'reading',
		size = 'md',
		class: cls = '',
		label = 'Kutu mascot',
		interactive = true
	}: Props = $props();

	let booping = $state(false);
	let boopTimer: ReturnType<typeof setTimeout> | null = null;

	let px = $derived(
		size === 'sm' ? 86 : size === 'lg' ? 148 : size === 'xl' ? 176 : 116
	);

	let hasWidthUtility = $derived(/(^|\s)(?:[a-z0-9-]+:)*w-/.test(cls));

	$effect(() => {
		return () => {
			if (boopTimer) clearTimeout(boopTimer);
		};
	});

	let bodyAnimClass = $derived(
		booping
			? 'kutu-boop'
			: mood === 'cheering'
				? 'kutu-cheer'
				: mood === 'excited'
					? 'kutu-excited'
					: mood === 'thinking'
						? 'kutu-tilt'
						: mood === 'sleepy'
							? 'kutu-bob-slow'
							: 'kutu-bob'
	);

	function triggerBoop() {
		if (!interactive) return;
		booping = false;
		if (boopTimer) clearTimeout(boopTimer);
		requestAnimationFrame(() => {
			booping = true;
			boopTimer = setTimeout(() => {
				booping = false;
			}, 520);
		});
	}
</script>

{#snippet kutuSvg()}
	<svg
		viewBox="0 0 120 120"
		fill="none"
		xmlns="http://www.w3.org/2000/svg"
		class="block h-full w-full shrink-0 select-none overflow-visible"
		role={interactive ? undefined : 'img'}
		aria-hidden={interactive ? 'true' : undefined}
		aria-label={interactive ? undefined : label}
	>
		<!-- Soft ground shadow -->
		<ellipse
			cx="60"
			cy="112"
			rx={mood === 'cheering' ? 32 : 38}
			ry="5.5"
			fill="#0f766e"
			opacity="0.16"
		/>

		<!-- Ambient mood particles (outside body bounce) -->
		{#if mood === 'cheering' || mood === 'excited' || booping}
			<g class="kutu-confetti">
				<path d="M16 24 L18.5 18 L21 24 L27 26.5 L21 29 L18.5 35 L16 29 L10 26.5 Z" fill="#f59e0b" />
				<path d="M101 18 L103 13 L105 18 L110 20 L105 22 L103 27 L101 22 L96 20 Z" fill="#2dd4bf" />
				<circle cx="107" cy="46" r="3.5" fill="#fbbf24" />
				<rect x="11" y="52" width="6" height="6" rx="1.8" transform="rotate(-20 11 52)" fill="#14b8a6" />
				<circle cx="58" cy="6" r="3" fill="#fcd34d" />
			</g>
		{/if}

		{#if mood === 'thinking'}
			<g class="kutu-float-spark">
				<circle cx="96" cy="30" r="3" fill="#2dd4bf" opacity="0.85" />
				<circle cx="103" cy="21" r="4.5" fill="#0d9488" opacity="0.9" />
				<text
					x="103"
					y="14"
					text-anchor="middle"
					fill="#d97706"
					font-family="Nunito, sans-serif"
					font-weight="900"
					font-size="14"
				>?</text>
			</g>
		{/if}

		{#if mood === 'focus'}
			<g class="kutu-sparkle" stroke="#f59e0b" stroke-width="2.4" stroke-linecap="round">
				<line x1="96" y1="24" x2="103" y2="19" />
				<line x1="99" y1="33" x2="107" y2="32" />
				<line x1="94" y1="16" x2="97" y2="10" />
			</g>
		{/if}

		{#if mood === 'sleepy'}
			<g fill="#0f766e" font-family="Nunito, sans-serif" font-weight="900">
				<text x="90" y="36" font-size="13" class="kutu-z1">z</text>
				<text x="101" y="22" font-size="17" class="kutu-z2">Z</text>
			</g>
		{/if}

		<!-- Main Animated Kutu Character -->
		<g class={bodyAnimClass}>
			<!-- Tail & Curved Bookworm Body Segments -->
			<circle cx="96" cy="83" r="14" fill="#115e59" />
			<path d="M90 73 A11 11 0 0 1 104 76" stroke="#2dd4bf" stroke-width="2.2" stroke-linecap="round" opacity="0.35" />

			<circle cx="80" cy="89" r="19" fill="#0f766e" />
			<path d="M72 75 A15 15 0 0 1 88 76" stroke="#2dd4bf" stroke-width="2.5" stroke-linecap="round" opacity="0.3" />

			<!-- Main Plump Torso -->
			<ellipse cx="56" cy="85" rx="25" ry="22" fill="#0d9488" />
			<!-- Soft Mint Belly -->
			<ellipse cx="53" cy="89" rx="15.5" ry="12.5" fill="#99f6e4" opacity="0.72" />

			<!-- Expressive Antennae -->
			{#if mood === 'sleepy'}
				<!-- Droopy sleepy antennae -->
				<path d="M40 31 C33 25 26 26 22 31" stroke="#134e4a" stroke-width="3.6" stroke-linecap="round" />
				<circle cx="21" cy="32" r="4.8" fill="#f59e0b" />
				<path d="M71 31 C78 25 85 26 89 31" stroke="#134e4a" stroke-width="3.6" stroke-linecap="round" />
				<circle cx="90" cy="32" r="4.8" fill="#f59e0b" />
			{:else}
				<g class="kutu-antenna-l">
					<path d="M41 29 C36 18 30 14 25 14" stroke="#134e4a" stroke-width="3.6" stroke-linecap="round" />
					<circle cx="24" cy="14" r="5" fill="#f59e0b" />
					<circle cx="22.5" cy="12.3" r="1.7" fill="#fef3c7" />
				</g>
				<g class="kutu-antenna-r">
					<path d="M70 29 C75 18 81 14 86 14" stroke="#134e4a" stroke-width="3.6" stroke-linecap="round" />
					<circle cx="87" cy="14" r="5" fill="#f59e0b" />
					<circle cx="85.5" cy="12.3" r="1.7" fill="#fef3c7" />
				</g>
			{/if}

			<!-- Big Round Chibi Head -->
			<circle cx="56" cy="54" r="29.5" fill="#14b8a6" />
			<!-- Subtle glossy crown highlight -->
			<ellipse cx="46" cy="34" rx="12" ry="5.5" transform="rotate(-15 46 34)" fill="#5eead4" opacity="0.5" />

			<!-- Cozy Amber Scarf -->
			<rect x="33" y="75" width="46" height="10" rx="5" fill="#d97706" />
			<rect x="37" y="77.4" width="38" height="2.4" rx="1.2" fill="#fde68a" opacity="0.6" />
			<path d="M68 80 L81 97 L69 95.5 Z" fill="#f59e0b" class="kutu-wag" />

			<!-- Warm Blush Cheeks -->
			<ellipse
				cx="32"
				cy="62"
				rx="5.4"
				ry="3.4"
				fill="#fb923c"
				opacity={mood === 'cheering' || mood === 'excited' ? 0.65 : 0.42}
			/>
			<ellipse
				cx="80"
				cy="62"
				rx="5.4"
				ry="3.4"
				fill="#fb923c"
				opacity={mood === 'cheering' || mood === 'excited' ? 0.65 : 0.42}
			/>

			<!-- EYES, EYEBROWS & MOUTH PER MOOD -->
			{#if mood === 'cheering'}
				<!-- Joyful high brows -->
				<path d="M36 37 Q44 32 51 37" stroke="#134e4a" stroke-width="3" stroke-linecap="round" />
				<path d="M61 37 Q68 32 76 37" stroke="#134e4a" stroke-width="3" stroke-linecap="round" />
				<!-- Happy crescent eyes -->
				<path d="M37 55 Q44 46 51 55" stroke="#134e4a" stroke-width="3.6" stroke-linecap="round" />
				<path d="M61 55 Q68 46 75 55" stroke="#134e4a" stroke-width="3.6" stroke-linecap="round" />
				<!-- Big joyful laughing mouth + coral tongue -->
				<path d="M47 62.5 Q56 75.5 65 62.5 Z" fill="#134e4a" />
				<ellipse cx="56" cy="69.5" rx="4.5" ry="2.6" fill="#fb7185" />

				<!-- Raised victory arms -->
				<path d="M33 83 C18 74 13 60 18 50" stroke="#14b8a6" stroke-width="8" stroke-linecap="round" />
				<path d="M79 83 C94 74 99 60 94 50" stroke="#14b8a6" stroke-width="8" stroke-linecap="round" />
				<!-- Golden star held in right hand -->
				<path
					d="M95 40 L97.6 45.2 L103.3 46 L99.1 50 L100.1 55.6 L95 52.9 L89.9 55.6 L90.9 50 L86.7 46 L92.4 45.2 Z"
					fill="#fbbf24"
					stroke="#b45309"
					stroke-width="1.4"
					stroke-linejoin="round"
				/>

			{:else if mood === 'excited'}
				<!-- Super happy high brows -->
				<path d="M36 36.5 Q44 31.5 51 36.5" stroke="#134e4a" stroke-width="3" stroke-linecap="round" />
				<path d="M61 36.5 Q68 31.5 76 36.5" stroke="#134e4a" stroke-width="3" stroke-linecap="round" />
				<!-- Big wide sparkling eyes -->
				<circle cx="44" cy="54" r="8.4" fill="#ffffff" />
				<circle cx="68" cy="54" r="8.4" fill="#ffffff" />
				<circle cx="44" cy="54" r="5.6" fill="#134e4a" />
				<circle cx="68" cy="54" r="5.6" fill="#134e4a" />
				<!-- Starry gleam inside each pupil -->
				<path
					d="M44 49.5 L45.2 52.8 L48.5 54 L45.2 55.2 L44 58.5 L42.8 55.2 L39.5 54 L42.8 52.8 Z"
					fill="#fde047"
					class="kutu-twinkle"
				/>
				<path
					d="M68 49.5 L69.2 52.8 L72.5 54 L69.2 55.2 L68 58.5 L66.8 55.2 L63.5 54 L66.8 52.8 Z"
					fill="#fde047"
					class="kutu-twinkle"
				/>
				<!-- Beaming open smile -->
				<path d="M48 63 Q56 74.5 64 63 Z" fill="#134e4a" />
				<ellipse cx="56" cy="69.5" rx="4" ry="2.2" fill="#fb7185" />
				<!-- Excited tucked fists -->
				<circle cx="34" cy="86" r="6" fill="#14b8a6" stroke="#0f766e" stroke-width="1.5" />
				<circle cx="78" cy="86" r="6" fill="#14b8a6" stroke="#0f766e" stroke-width="1.5" />

			{:else if mood === 'sleepy'}
				<!-- Soft droopy brows -->
				<path d="M36 42 Q44 40 51 43" stroke="#134e4a" stroke-width="2.6" stroke-linecap="round" />
				<path d="M61 43 Q68 40 76 42" stroke="#134e4a" stroke-width="2.6" stroke-linecap="round" />
				<!-- Closed peaceful sleeping eyes -->
				<path d="M37 55 Q44 60.5 51 55" stroke="#134e4a" stroke-width="3.2" stroke-linecap="round" />
				<path d="M61 55 Q68 60.5 75 55" stroke="#134e4a" stroke-width="3.2" stroke-linecap="round" />
				<!-- Cute sleepy mouth + breathing sleep bubble -->
				<circle cx="56" cy="66.5" r="2.6" fill="#134e4a" opacity="0.85" />
				<circle
					cx="63"
					cy="64"
					r="5.5"
					fill="#ccfbf1"
					fill-opacity="0.72"
					stroke="#0f766e"
					stroke-width="1.4"
					class="kutu-bubble"
				/>

			{:else if mood === 'thinking'}
				<!-- Asymmetric curious brows (right raised!) -->
				<path d="M36 41.5 Q44 40 51 41.5" stroke="#134e4a" stroke-width="2.9" stroke-linecap="round" />
				<path d="M61 38 Q68 32.5 76 37" stroke="#134e4a" stroke-width="2.9" stroke-linecap="round" />
				<!-- Big eyes looking thoughtfully up-right -->
				<g class="kutu-blink">
					<circle cx="44" cy="54" r="8.2" fill="#ffffff" />
					<circle cx="68" cy="54" r="8.2" fill="#ffffff" />
					<circle cx="46.2" cy="52" r="4.8" fill="#134e4a" />
					<circle cx="70.2" cy="52" r="4.8" fill="#134e4a" />
					<circle cx="47.8" cy="50.4" r="1.7" fill="#ffffff" />
					<circle cx="71.8" cy="50.4" r="1.7" fill="#ffffff" />
				</g>
				<!-- Curious "hmm" mouth -->
				<path d="M51 66.5 Q56 64.5 61 67" stroke="#134e4a" stroke-width="2.8" stroke-linecap="round" />
				<!-- Paw resting on chin -->
				<path d="M34 86 C34 78 41 72 47 72" stroke="#14b8a6" stroke-width="7.5" stroke-linecap="round" />
				<circle cx="48" cy="72" r="5" fill="#2dd4bf" stroke="#0f766e" stroke-width="1.4" />

			{:else if mood === 'focus'}
				<!-- Determined angled brows -->
				<path d="M36 40.5 L51 44" stroke="#134e4a" stroke-width="3.2" stroke-linecap="round" />
				<path d="M76 40.5 L61 44" stroke="#134e4a" stroke-width="3.2" stroke-linecap="round" />
				<!-- Focused eyes scanning down toward the book -->
				<g class="kutu-blink">
					<circle cx="44" cy="54.5" r="8" fill="#ffffff" />
					<circle cx="68" cy="54.5" r="8" fill="#ffffff" />
					<g class="kutu-scan">
						<circle cx="44" cy="56.4" r="4.8" fill="#134e4a" />
						<circle cx="68" cy="56.4" r="4.8" fill="#134e4a" />
						<circle cx="45.6" cy="54.6" r="1.6" fill="#ffffff" />
						<circle cx="69.6" cy="54.6" r="1.6" fill="#ffffff" />
					</g>
				</g>
				<!-- Determined little smile -->
				<path d="M51.5 66.5 Q56 68 60.5 66" stroke="#134e4a" stroke-width="2.8" stroke-linecap="round" />

			{:else if mood === 'waving'}
				<!-- Friendly raised brows -->
				<path d="M36 38.5 Q44 34.5 51 38.5" stroke="#134e4a" stroke-width="2.9" stroke-linecap="round" />
				<path d="M61 38.5 Q68 34.5 76 38.5" stroke="#134e4a" stroke-width="2.9" stroke-linecap="round" />
				<!-- Big warm glossy eyes -->
				<g class="kutu-blink">
					<circle cx="44" cy="54" r="8.2" fill="#ffffff" />
					<circle cx="68" cy="54" r="8.2" fill="#ffffff" />
					<circle cx="44.5" cy="54" r="5" fill="#134e4a" />
					<circle cx="68.5" cy="54" r="5" fill="#134e4a" />
					<circle cx="46.4" cy="52" r="1.9" fill="#ffffff" />
					<circle cx="70.4" cy="52" r="1.9" fill="#ffffff" />
					<circle cx="42.8" cy="56" r="1" fill="#ffffff" opacity="0.8" />
					<circle cx="66.8" cy="56" r="1" fill="#ffffff" opacity="0.8" />
				</g>
				<!-- Big cheerful smile with tongue -->
				<path d="M48.5 63.5 Q56 73 63.5 63.5 Z" fill="#134e4a" />
				<ellipse cx="56" cy="68.8" rx="3.8" ry="2" fill="#fb7185" />

				<!-- Lively waving left arm -->
				<g class="kutu-wave">
					<path d="M33 84 C19 76 13 62 17 51" stroke="#14b8a6" stroke-width="8" stroke-linecap="round" />
				</g>
				<!-- Hugging a cozy hardcover book on the right -->
				<g transform="rotate(10 86 85)">
					<rect x="78" y="76" width="21" height="25" rx="4" fill="#d97706" stroke="#134e4a" stroke-width="2.2" />
					<line x1="84" y1="77" x2="84" y2="100" stroke="#fef3c7" stroke-width="2.4" />
					<rect x="88" y="83" width="7" height="3" rx="1" fill="#fde68a" />
				</g>

			{:else}
				<!-- Reading: warm relaxed brows + scanning eyes -->
				<path d="M36 39.5 Q44 36.5 51 39.5" stroke="#134e4a" stroke-width="2.8" stroke-linecap="round" />
				<path d="M61 39.5 Q68 36.5 76 39.5" stroke="#134e4a" stroke-width="2.8" stroke-linecap="round" />
				<g class="kutu-blink">
					<circle cx="44" cy="54" r="8.2" fill="#ffffff" />
					<circle cx="68" cy="54" r="8.2" fill="#ffffff" />
					<g class="kutu-scan">
						<circle cx="44" cy="55.6" r="4.8" fill="#134e4a" />
						<circle cx="68" cy="55.6" r="4.8" fill="#134e4a" />
						<circle cx="45.8" cy="53.8" r="1.7" fill="#ffffff" />
						<circle cx="69.8" cy="53.8" r="1.7" fill="#ffffff" />
					</g>
				</g>
				<!-- Gentle warm reading smile -->
				<path d="M50.5 65.5 Q56 70.5 61.5 65.5" stroke="#134e4a" stroke-width="2.8" stroke-linecap="round" />
			{/if}

			<!-- Signature Round Bookworm Glasses (spacious framing around the big eyes) -->
			<g stroke="#134e4a" stroke-width="2.8" fill="#ffffff" fill-opacity="0.14">
				<circle cx="44" cy="54" r="10.8" />
				<circle cx="68" cy="54" r="10.8" />
				<path d="M54.8 54 Q56 52.5 57.2 54" fill="none" stroke-linecap="round" />
			</g>

			<!-- Book Props -->
			{#if mood === 'reading' || mood === 'focus'}
				<g>
					<!-- Open book cover & pages -->
					<path
						d="M20 89 L56 96 L56 114 L20 107 Z"
						fill="#fffbeb"
						stroke="#0f766e"
						stroke-width="2.6"
						stroke-linejoin="round"
					/>
					<path
						d="M92 89 L56 96 L56 114 L92 107 Z"
						fill="#fef3c7"
						stroke="#0f766e"
						stroke-width="2.6"
						stroke-linejoin="round"
					/>
					<!-- Subtle text lines on pages -->
					<line x1="27" y1="96" x2="48" y2="100" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round" />
					<line x1="27" y1="101" x2="46" y2="104.5" stroke="#cbd5e1" stroke-width="2" stroke-linecap="round" />
					<line x1="64" y1="100" x2="85" y2="96" stroke="#fcd34d" stroke-width="2" stroke-linecap="round" />
					<line x1="66" y1="104.5" x2="85" y2="101" stroke="#fcd34d" stroke-width="2" stroke-linecap="round" />
					<!-- Cute amber bookmark ribbon -->
					<path d="M54 96 L54 117 L56 114.5 L58 117 L58 96 Z" fill="#f59e0b" />
					<!-- Little chubby paws gripping book edges -->
					<circle cx="29" cy="90" r="5.8" fill="#14b8a6" stroke="#0f766e" stroke-width="1.6" />
					<circle cx="83" cy="90" r="5.8" fill="#14b8a6" stroke="#0f766e" stroke-width="1.6" />
				</g>
			{:else if mood === 'sleepy'}
				<!-- Cozy stacked books pillow -->
				<rect x="20" y="99" width="76" height="12" rx="4" fill="#0f766e" stroke="#134e4a" stroke-width="1.8" />
				<rect x="26" y="102" width="64" height="6" rx="2" fill="#fffbeb" />
				<rect x="27" y="90" width="62" height="10" rx="3.5" fill="#d97706" stroke="#134e4a" stroke-width="1.8" />
				<rect x="33" y="92.5" width="50" height="5" rx="1.5" fill="#fef3c7" />
			{/if}
		</g>
	</svg>
{/snippet}

{#if interactive}
	<button
		type="button"
		onclick={triggerBoop}
		aria-label={label}
		style={hasWidthUtility ? undefined : `width: ${px}px; height: ${px}px;`}
		class="inline-flex shrink-0 cursor-pointer items-center justify-center rounded-2xl border-0 bg-transparent p-0 transition-transform hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-accent {cls}"
	>
		{@render kutuSvg()}
	</button>
{:else}
	<span
		style={hasWidthUtility ? undefined : `width: ${px}px; height: ${px}px;`}
		class="inline-flex shrink-0 items-center justify-center {cls}"
	>
		{@render kutuSvg()}
	</span>
{/if}
