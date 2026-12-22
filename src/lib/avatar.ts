import type { MascotMood } from '$lib/components/Mascot.svelte';

export const AVATAR_COOKIE = 'kutubuku_avatar';

export type AvatarId = MascotMood | 'initials';

export interface AvatarOption {
	id: AvatarId;
	labelId: string;
	labelEn: string;
	bgClass: string;
}

export const AVATAR_OPTIONS: AvatarOption[] = [
	{ id: 'reading', labelId: 'Kutu Membaca', labelEn: 'Reading Kutu', bgClass: 'bg-teal-50' },
	{ id: 'waving', labelId: 'Kutu Menyapa', labelEn: 'Waving Kutu', bgClass: 'bg-emerald-50' },
	{ id: 'excited', labelId: 'Kutu Semangat', labelEn: 'Excited Kutu', bgClass: 'bg-amber-50' },
	{ id: 'cheering', labelId: 'Kutu Juara', labelEn: 'Cheering Kutu', bgClass: 'bg-yellow-50' },
	{ id: 'focus', labelId: 'Kutu Fokus', labelEn: 'Focused Kutu', bgClass: 'bg-sky-50' },
	{ id: 'thinking', labelId: 'Kutu Berpikir', labelEn: 'Thinking Kutu', bgClass: 'bg-indigo-50' },
	{ id: 'sleepy', labelId: 'Kutu Santai', labelEn: 'Cozy Kutu', bgClass: 'bg-rose-50' },
	{ id: 'initials', labelId: 'Inisial Nama', labelEn: 'Name Initials', bgClass: 'bg-zinc-100' }
];

const VALID_AVATAR_IDS = new Set<string>(AVATAR_OPTIONS.map((o) => o.id));

export function normalizeAvatar(raw?: string | null): AvatarId {
	if (raw && VALID_AVATAR_IDS.has(raw)) {
		return raw as AvatarId;
	}
	return 'reading';
}

export function getAvatarOption(id: AvatarId): AvatarOption {
	return AVATAR_OPTIONS.find((o) => o.id === id) ?? AVATAR_OPTIONS[0];
}
