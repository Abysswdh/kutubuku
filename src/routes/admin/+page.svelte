<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { t, type Lang } from '$lib/i18n';
	import type { AdminBadgeRow, CatalogBook, VerificationStatus } from '$lib/server/catalog';
	import GenreSelect from '$lib/components/GenreSelect.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type AdminTab = 'queue' | 'catalog' | 'users' | 'badges';

	let lang = $derived<Lang>(page.data.lang === 'en' ? 'en' : 'id');
	let genres = $derived<string[]>(page.data.genres ?? []);
	let activeTab = $derived.by<AdminTab>(() => {
		const param = page.url.searchParams.get('tab');
		if (param === 'queue' || param === 'catalog' || param === 'users' || param === 'badges') {
			return param;
		}
		const def = data.defaultTab;
		if (def === 'catalog' || def === 'users' || def === 'badges') return def;
		return 'queue';
	});

	let busyId = $state<string | null>(null);
	let feedback = $state<string | null>(null);
	let errorMsg = $state<string | null>(null);

	let pendingBooks = $derived(data.books.filter((b) => b.verificationStatus === 'pending'));
	let verifiedCount = $derived(data.books.filter((b) => b.verificationStatus === 'verified').length);
	let rejectedCount = $derived(data.books.filter((b) => b.verificationStatus === 'rejected').length);
	let adminUsersCount = $derived(data.users.filter((u) => u.role === 'admin').length);
	let readerUsersCount = $derived(data.users.length - adminUsersCount);

	// Map normalized lowercase title -> list of bookIds for duplicate warnings
	let duplicateMap = $derived.by(() => {
		const map = new Map<string, string[]>();
		for (const b of data.books) {
			const key = b.title.trim().toLowerCase();
			if (!key) continue;
			const list = map.get(key) ?? [];
			list.push(b.bookId);
			map.set(key, list);
		}
		return map;
	});

	let catalogSearch = $state('');
	let catalogFilter = $state<'all' | VerificationStatus>('all');
	let showCreateModal = $state(false);

	let filteredBooks = $derived.by(() => {
		const q = catalogSearch.trim().toLowerCase();
		return data.books.filter((b) => {
			if (catalogFilter !== 'all' && b.verificationStatus !== catalogFilter) return false;
			if (!q) return true;
			return (
				b.title.toLowerCase().includes(q) ||
				b.author.toLowerCase().includes(q) ||
				b.publisher.toLowerCase().includes(q) ||
				(b.isbn13 ?? '').toLowerCase().includes(q) ||
				b.bookId.toLowerCase().includes(q)
			);
		});
	});

	let userSearch = $state('');
	let userRoleFilter = $state<'all' | 'user' | 'admin'>('all');

	let filteredUsers = $derived.by(() => {
		const q = userSearch.trim().toLowerCase();
		return data.users.filter((u) => {
			if (userRoleFilter !== 'all' && u.role !== userRoleFilter) return false;
			if (!q) return true;
			return (
				u.userName.toLowerCase().includes(q) ||
				u.userEmail.toLowerCase().includes(q) ||
				u.userId.toLowerCase().includes(q)
			);
		});
	});

	let editingBookId = $state<string | null>(null);
	let editTitle = $state('');
	let editAuthor = $state('');
	let editPublisher = $state('');
	let editGenre = $state('');
	let editIsbn = $state('');
	let editPages = $state(250);
	let confirmDeleteId = $state<string | null>(null);

	let newTitle = $state('');
	let newAuthor = $state('');
	let newPublisher = $state('');
	let newGenre = $state('');
	let newIsbn = $state('');
	let newPages = $state('300');
	let isCreating = $state(false);

	let badgeName = $state('');
	let badgeDesc = $state('');
	let badgeCriteriaType = $state<AdminBadgeRow['criteriaType']>('streak_days');
	let badgeCriteriaValue = $state('7');
	let isCreatingBadge = $state(false);
	let createError = $state<string | null>(null);

	$effect(() => {
		activeTab;
		editingBookId = null;
		confirmDeleteId = null;
		feedback = null;
		errorMsg = null;
	});

	function handleAdminKeydown(e: KeyboardEvent) {
		if (showCreateModal && e.key === 'Escape') {
			showCreateModal = false;
			createError = null;
		}
	}

	function statusLabel(status: VerificationStatus): string {
		if (status === 'verified') return t(lang, 'Terverifikasi', 'Verified');
		if (status === 'pending') return t(lang, 'Menunggu', 'Pending');
		return t(lang, 'Ditolak', 'Rejected');
	}

	function roleLabel(role: 'user' | 'admin'): string {
		return role === 'admin' ? 'Admin' : t(lang, 'Pembaca', 'Reader');
	}

	function criteriaLabel(type: AdminBadgeRow['criteriaType']): string {
		if (type === 'streak_days') return t(lang, 'Hari Streak', 'Streak Days');
		if (type === 'books_finished') return t(lang, 'Buku Selesai', 'Books Finished');
		return t(lang, 'Halaman Dibaca', 'Pages Read');
	}

	function otherDuplicates(book: CatalogBook): string[] {
		const ids = duplicateMap.get(book.title.trim().toLowerCase()) ?? [];
		return ids.filter((id) => id !== book.bookId);
	}

	function startEdit(book: CatalogBook) {
		editingBookId = book.bookId;
		confirmDeleteId = null;
		editTitle = book.title;
		editAuthor = book.author;
		editPublisher = book.publisher;
		editGenre = book.genre;
		editIsbn = book.isbn13 ?? '';
		editPages = book.pageCount;
	}

	async function moderate(bookId: string, status: VerificationStatus, withEdits = false) {
		if (withEdits) {
			if (!editTitle.trim()) {
				errorMsg = t(lang, 'Judul buku wajib diisi.', 'Book title is required.');
				return;
			}
			if (!Number.isFinite(Number(editPages)) || Number(editPages) < 1) {
				errorMsg = t(lang, 'Jumlah halaman minimal 1.', 'Page count must be at least 1.');
				return;
			}
		}

		busyId = bookId;
		feedback = null;
		errorMsg = null;
		try {
			const payload = withEdits
				? {
						bookId,
						verificationStatus: status,
						title: editTitle,
						author: editAuthor,
						publisher: editPublisher,
						genre: editGenre,
						isbn13: editIsbn,
						pageCount: Number(editPages)
					}
				: { bookId, verificationStatus: status };

			const res = await fetch('/api/admin/books', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload)
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				errorMsg = json.error ?? t(lang, 'Moderasi gagal.', 'Moderation failed.');
				return;
			}
			editingBookId = null;
			feedback = t(
				lang,
				`${bookId} diperbarui (${statusLabel(status)}).`,
				`Updated ${bookId} (${statusLabel(status)}).`
			);
			await invalidateAll();
		} catch {
			errorMsg = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			busyId = null;
		}
	}

	async function deleteBookPermanently(bookId: string) {
		busyId = bookId;
		feedback = null;
		errorMsg = null;
		try {
			const res = await fetch('/api/admin/books', {
				method: 'DELETE',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ bookId })
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				errorMsg = json.error ?? t(lang, 'Gagal menghapus buku.', 'Could not delete book.');
				return;
			}
			confirmDeleteId = null;
			editingBookId = null;
			feedback = t(
				lang,
				`${bookId} dihapus permanen dari database.`,
				`Permanently deleted ${bookId} from database.`
			);
			await invalidateAll();
		} catch {
			errorMsg = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			busyId = null;
		}
	}

	async function handleCreateOfficial(e: SubmitEvent) {
		e.preventDefault();
		isCreating = true;
		feedback = null;
		createError = null;
		try {
			const res = await fetch('/api/admin/books', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					title: newTitle,
					author: newAuthor,
					publisher: newPublisher,
					genre: newGenre,
					isbn13: newIsbn,
					pageCount: Number(newPages)
				})
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				createError = json.error ?? t(lang, 'Gagal menambahkan buku resmi.', 'Failed to add official book.');
				return;
			}
			newTitle = '';
			newAuthor = '';
			newPublisher = '';
			newGenre = '';
			newIsbn = '';
			newPages = '300';
			showCreateModal = false;
			feedback = t(
				lang,
				`Buku terverifikasi ${json.bookId} ditambahkan ke Katalog!`,
				`Added verified book ${json.bookId} to Master Catalog!`
			);
			await invalidateAll();
		} catch {
			createError = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			isCreating = false;
		}
	}

	async function toggleUserRole(userId: string, currentRole: 'user' | 'admin') {
		busyId = userId;
		feedback = null;
		errorMsg = null;
		const nextRole = currentRole === 'admin' ? 'user' : 'admin';
		try {
			const res = await fetch('/api/admin/users', {
				method: 'PATCH',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ userId, role: nextRole })
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				errorMsg = json.error ?? t(lang, 'Gagal mengubah peran.', 'Failed to update role.');
				return;
			}
			feedback = t(
				lang,
				`Peran ${userId} diubah menjadi ${roleLabel(nextRole)}.`,
				`Updated ${userId} role to ${roleLabel(nextRole)}.`
			);
			await invalidateAll();
		} catch {
			errorMsg = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			busyId = null;
		}
	}

	async function handleCreateBadge(e: SubmitEvent) {
		e.preventDefault();
		isCreatingBadge = true;
		feedback = null;
		errorMsg = null;
		try {
			const res = await fetch('/api/admin/badges', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					badgeName,
					description: badgeDesc,
					criteriaType: badgeCriteriaType,
					criteriaValue: Number(badgeCriteriaValue)
				})
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				errorMsg = json.error ?? t(lang, 'Gagal membuat lencana.', 'Failed to create badge.');
				return;
			}
			badgeName = '';
			badgeDesc = '';
			badgeCriteriaValue = '7';
			feedback = t(lang, `Lencana ${json.badgeId} berhasil dibuat!`, `Created badge ${json.badgeId}!`);
			await invalidateAll();
		} catch {
			errorMsg = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			isCreatingBadge = false;
		}
	}

	async function deleteBadge(badgeId: string) {
		busyId = badgeId;
		feedback = null;
		errorMsg = null;
		try {
			const res = await fetch('/api/admin/badges', {
				method: 'DELETE',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ badgeId })
			});
			const json = await res.json();
			if (!res.ok || !json.ok) {
				errorMsg = json.error ?? t(lang, 'Gagal menghapus lencana.', 'Failed to delete badge.');
				return;
			}
			confirmDeleteId = null;
			feedback = t(lang, `Lencana ${badgeId} dihapus.`, `Deleted badge ${badgeId}.`);
			await invalidateAll();
		} catch {
			errorMsg = t(lang, 'Koneksi terputus. Coba lagi.', 'Network error. Please try again.');
		} finally {
			busyId = null;
		}
	}
</script>

<svelte:window onkeydown={handleAdminKeydown} />

<svelte:head>
	<title>{t(lang, 'Panel Admin — Kutubuku', 'Admin Console — Kutubuku')}</title>
</svelte:head>

<div class="space-y-6">
	<!-- Focused Section Header -->
	<div class="flex flex-wrap items-center justify-between gap-3">
		{#if activeTab === 'queue'}
			<div>
				<h1 class="text-2xl font-extrabold tracking-tight text-zinc-900">
					{t(lang, 'Antrean Moderasi', 'Moderation Queue')}
				</h1>
				<p class="text-xs font-medium text-zinc-500">
					{t(
						lang,
						'Tinjau buku kiriman pengguna sebelum masuk ke katalog resmi.',
						'Review user-submitted books before approving them into the official catalog.'
					)}
				</p>
			</div>
			<button
				type="button"
				onclick={() => (showCreateModal = true)}
				class="rounded-xl bg-accent px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-accent-hover"
			>
				{t(lang, '+ Buku Resmi', '+ Official Book')}
			</button>
		{:else if activeTab === 'catalog'}
			<div>
				<div class="flex items-center gap-2">
					<h1 class="text-2xl font-extrabold tracking-tight text-zinc-900">
						{t(lang, 'Katalog Master', 'Master Catalog')}
					</h1>
					<span class="rounded-lg bg-zinc-100 px-2 py-0.5 text-xs font-extrabold text-zinc-600">
						{data.books.length}
					</span>
				</div>
				<p class="text-xs font-medium text-zinc-500">
					{t(
						lang,
						'Cari, edit metadata, ubah status verifikasi, atau hapus buku dari katalog.',
						'Search, edit metadata, toggle verification status, or remove books from the catalog.'
					)}
				</p>
			</div>
			<button
				type="button"
				onclick={() => (showCreateModal = true)}
				class="rounded-xl bg-accent px-4 py-2.5 text-xs font-extrabold text-white transition hover:bg-accent-hover"
			>
				{t(lang, '+ Buku Resmi', '+ Official Book')}
			</button>
		{:else if activeTab === 'users'}
			<div>
				<h1 class="text-2xl font-extrabold tracking-tight text-zinc-900">
					{t(lang, 'Manajemen Pengguna', 'User Management')}
				</h1>
				<p class="text-xs font-medium text-zinc-500">
					{t(
						lang,
						`${readerUsersCount} pembaca aktif · ${adminUsersCount} admin terdaftar.`,
						`${readerUsersCount} active readers · ${adminUsersCount} admin accounts.`
					)}
				</p>
			</div>
		{:else}
			<div>
				<div class="flex items-center gap-2">
					<h1 class="text-2xl font-extrabold tracking-tight text-zinc-900">
						{t(lang, 'Lencana Pencapaian', 'Achievement Badges')}
					</h1>
					<span class="rounded-lg bg-zinc-100 px-2 py-0.5 text-xs font-extrabold text-zinc-600">
						{data.badges.length}
					</span>
				</div>
				<p class="text-xs font-medium text-zinc-500">
					{t(
						lang,
						'Atur lencana gamifikasi berdasarkan hari streak, buku selesai, atau total halaman.',
						'Manage gamified milestones based on streak days, books finished, or pages read.'
					)}
				</p>
			</div>
		{/if}
	</div>

	{#if feedback}
		<div class="flex items-center gap-2 rounded-xl border border-teal-200 bg-teal-50 px-4 py-2.5 text-xs font-bold text-teal-800">
			<Icon name="check-circle" class="h-4 w-4 shrink-0 text-teal-600" />
			<span>{feedback}</span>
		</div>
	{/if}
	{#if errorMsg}
		<div class="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-bold text-red-700">
			<Icon name="alert-triangle" class="h-4 w-4 shrink-0 text-red-600" />
			<span>{errorMsg}</span>
		</div>
	{/if}

	<!-- VIEW 1: MODERATION QUEUE -->
	{#if activeTab === 'queue'}
		<!-- Compact Platform Overview Strip -->
		<div class="grid grid-cols-2 divide-y divide-zinc-100 overflow-hidden rounded-2xl border-2 border-zinc-200 bg-white sm:grid-cols-4 sm:divide-x sm:divide-y-0">
			<div class="p-4">
				<div class="text-xl font-black text-reward">{data.stats.pendingBooks}</div>
				<div class="text-[11px] font-bold text-zinc-400 uppercase">
					{t(lang, 'Menunggu', 'Pending')}
				</div>
			</div>
			<a href="/admin?tab=catalog" class="block p-4 transition hover:bg-zinc-50">
				<div class="text-xl font-black text-accent">{data.stats.verifiedBooks}</div>
				<div class="text-[11px] font-bold text-zinc-400 uppercase">
					{t(lang, 'Terverifikasi', 'Verified')} →
				</div>
			</a>
			<a href="/admin?tab=users" class="block p-4 transition hover:bg-zinc-50">
				<div class="text-xl font-black text-zinc-900">{data.stats.totalUsers}</div>
				<div class="text-[11px] font-bold text-zinc-400 uppercase">
					{t(lang, 'Pembaca', 'Readers')} →
				</div>
			</a>
			<div class="p-4">
				<div class="text-xl font-black text-zinc-900">{data.stats.totalPagesLogged.toLocaleString()}</div>
				<div class="text-[11px] font-bold text-zinc-400 uppercase">
					{t(lang, 'Halaman Tercatat', 'Pages Logged')}
				</div>
			</div>
		</div>

		{#if pendingBooks.length === 0}
			<div class="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-10 text-center space-y-2.5">
				<div class="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-600">
					<Icon name="check-circle" class="h-6 w-6" />
				</div>
				<p class="text-sm font-extrabold text-slate-800">
					{t(lang, 'Antrean moderasi bersih!', 'Moderation queue is clear!')}
				</p>
				<p class="text-xs font-medium text-slate-400">
					{t(lang, 'Buku kiriman pengguna akan muncul di sini untuk diverifikasi, diedit, atau dihapus.', 'User-submitted books will appear here for you to verify, edit, or delete.')}
				</p>
			</div>
		{:else}
			<div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
				{#each pendingBooks as book (book.bookId)}
					{@const dupes = otherDuplicates(book)}
					<article class="flex flex-col justify-between rounded-2xl border-2 border-reward-muted bg-white p-4 space-y-3">
						<div class="space-y-2.5">
							<div class="flex items-start justify-between gap-3">
								<div class="min-w-0">
									<div class="flex flex-wrap items-center gap-1.5">
										<span class="rounded-md bg-reward-subtle px-2 py-0.5 text-[10px] font-extrabold text-reward-text uppercase">
											{t(lang, 'Menunggu', 'Pending')} · {book.bookId}
										</span>
										<span class="rounded-md bg-zinc-100 px-2 py-0.5 text-[10px] font-bold text-zinc-500">
											{book.shelfCount ?? 0} {t(lang, 'rak', 'shelves')}
										</span>
									</div>
									<h2 class="mt-1.5 text-base font-extrabold text-zinc-900">{book.title}</h2>
									<p class="text-xs font-semibold text-zinc-500">
										{book.author} · {book.publisher} · {book.genre} · {book.pageCount}{t(lang, ' hlm', 'p')}
									</p>
									{#if book.submittedBy}
										<p class="mt-1 text-[11px] font-semibold text-zinc-400">
											{t(lang, 'Diajukan oleh', 'Submitted by')}: <span class="text-zinc-600">{book.submittedBy}</span>
										</p>
									{/if}
								</div>
								<button
									type="button"
									onclick={() => (editingBookId === book.bookId ? (editingBookId = null) : startEdit(book))}
									class="shrink-0 rounded-xl border border-zinc-200 px-2.5 py-1.5 text-xs font-bold text-zinc-600 hover:bg-zinc-50"
								>
									{editingBookId === book.bookId ? t(lang, 'Tutup', 'Close') : 'Edit'}
								</button>
							</div>

							{#if dupes.length > 0}
								<div class="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] font-bold text-amber-800">
									<Icon name="alert-triangle" class="h-3.5 w-3.5 shrink-0 text-amber-600" />
									<span>
										{t(
											lang,
											`Kemungkinan duplikat judul dengan: ${dupes.join(', ')}`,
											`Possible duplicate title with: ${dupes.join(', ')}`
										)}
									</span>
								</div>
							{/if}

							{#if editingBookId === book.bookId}
								<div class="grid grid-cols-2 gap-2 border-t border-zinc-100 pt-3">
									<input type="text" bind:value={editTitle} placeholder={t(lang, 'Judul', 'Title')} class="col-span-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold" />
									<input type="text" bind:value={editAuthor} placeholder={t(lang, 'Penulis', 'Author')} class="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold" />
									<input type="text" bind:value={editPublisher} placeholder={t(lang, 'Penerbit', 'Publisher')} class="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold" />
									<GenreSelect bind:value={editGenre} {genres} {lang} />
									<input type="number" min="1" bind:value={editPages} placeholder={t(lang, 'Halaman', 'Pages')} class="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold" />
									<input type="text" bind:value={editIsbn} placeholder={t(lang, 'ISBN-13 (13 digit, opsional)', 'ISBN-13 (13 digits, optional)')} class="col-span-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold" />
								</div>
							{/if}
						</div>

						<div class="flex flex-wrap items-center gap-2 border-t border-zinc-100 pt-3">
							<button
								type="button"
								disabled={busyId === book.bookId}
								onclick={() => moderate(book.bookId, 'verified', editingBookId === book.bookId)}
								class="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-accent py-2 text-xs font-extrabold text-white hover:bg-accent-hover disabled:opacity-50"
							>
								<Icon name="check" class="h-3.5 w-3.5" strokeWidth={2.5} />
								<span>{t(lang, 'Setujui & Verifikasi', 'Approve & Verify')}</span>
							</button>
							<button
								type="button"
								disabled={busyId === book.bookId}
								onclick={() => moderate(book.bookId, 'rejected')}
								class="rounded-xl border-2 border-zinc-200 bg-white px-3 py-2 text-xs font-extrabold text-zinc-600 hover:bg-zinc-50 disabled:opacity-50"
							>
								{t(lang, 'Tolak', 'Reject')}
							</button>
							{#if confirmDeleteId === book.bookId}
								<button
									type="button"
									disabled={busyId === book.bookId}
									onclick={() => deleteBookPermanently(book.bookId)}
									class="rounded-xl bg-red-600 px-3 py-2 text-xs font-extrabold text-white hover:bg-red-700"
								>
									{t(lang, 'Yakin Hapus', 'Confirm Delete')}
								</button>
								<button
									type="button"
									onclick={() => (confirmDeleteId = null)}
									class="rounded-xl border border-zinc-200 px-2.5 py-2 text-xs font-bold text-zinc-500"
								>
									{t(lang, 'Batal', 'Cancel')}
								</button>
							{:else}
								<button
									type="button"
									onclick={() => (confirmDeleteId = book.bookId)}
									class="rounded-xl border-2 border-red-200 bg-red-50 px-3 py-2 text-xs font-extrabold text-red-600 hover:bg-red-100"
								>
									{t(lang, 'Hapus', 'Delete')}
								</button>
							{/if}
						</div>
					</article>
				{/each}
			</div>
		{/if}

	<!-- VIEW 2: MASTER CATALOG -->
	{:else if activeTab === 'catalog'}
		<div class="space-y-4">
			<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
				<input
					type="search"
					bind:value={catalogSearch}
					placeholder={t(lang, 'Cari judul, penulis, penerbit, ISBN-13, atau ID...', 'Search title, author, publisher, ISBN-13, or ID...')}
					class="flex-1 rounded-2xl border-2 border-zinc-200 bg-white px-4 py-2.5 text-xs font-semibold focus:border-accent focus:outline-none"
				/>
				<div class="flex flex-wrap gap-1.5">
					{#each [
						{ id: 'all', label: t(lang, 'Semua', 'All'), count: data.books.length },
						{ id: 'verified', label: t(lang, 'Terverifikasi', 'Verified'), count: verifiedCount },
						{ id: 'pending', label: t(lang, 'Menunggu', 'Pending'), count: pendingBooks.length },
						{ id: 'rejected', label: t(lang, 'Ditolak', 'Rejected'), count: rejectedCount }
					] as f (f.id)}
						<button
							type="button"
							onclick={() => (catalogFilter = f.id as 'all' | VerificationStatus)}
							class="rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold transition {catalogFilter === f.id
								? 'border-accent bg-accent text-white'
								: 'border-zinc-200 bg-white text-zinc-500 hover:border-zinc-300'}"
						>
							{f.label} ({f.count})
						</button>
					{/each}
				</div>
			</div>

			{#if filteredBooks.length === 0}
				<div class="rounded-2xl border-2 border-dashed border-zinc-200 bg-white p-8 text-center text-xs font-bold text-zinc-400">
					{t(lang, 'Tidak ada buku yang cocok dengan filter.', 'No books matched your filter.')}
				</div>
			{:else}
				<!-- Desktop Table View (no overflow-hidden so GenreSelect dropdown never clips) -->
				<div class="hidden rounded-2xl border border-slate-200 bg-white shadow-xs lg:block">
					<table class="w-full text-left text-xs">
						<thead class="border-b border-slate-200 bg-slate-50 text-[11px] font-extrabold text-slate-500 uppercase">
							<tr>
								<th class="rounded-tl-2xl px-4 py-3">{t(lang, 'Buku', 'Book')}</th>
								<th class="px-4 py-3">{t(lang, 'Penulis & Penerbit', 'Author & Publisher')}</th>
								<th class="px-4 py-3">{t(lang, 'Genre & Hlm', 'Genre & Pages')}</th>
								<th class="px-4 py-3">{t(lang, 'Rak', 'Shelves')}</th>
								<th class="px-4 py-3">Status</th>
								<th class="rounded-tr-2xl px-4 py-3 text-right">{t(lang, 'Aksi', 'Actions')}</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-slate-100">
							{#each filteredBooks as book (book.bookId)}
								<tr class="hover:bg-slate-50/70">
									<td class="px-4 py-3">
										<div class="font-extrabold text-slate-900">{book.title}</div>
										<div class="text-[11px] font-bold text-slate-400">
											{book.bookId}{#if book.isbn13} · {book.isbn13}{/if}
										</div>
									</td>
									<td class="px-4 py-3">
										<div class="font-semibold text-slate-800">{book.author}</div>
										<div class="text-[11px] text-slate-400">{book.publisher}</div>
									</td>
									<td class="px-4 py-3">
										<span class="rounded-md bg-slate-100 px-2 py-0.5 text-[10px] font-bold text-slate-600">{book.genre}</span>
										<div class="mt-1 text-[11px] font-bold text-slate-400">{book.pageCount} {t(lang, 'hlm', 'p')}</div>
									</td>
									<td class="px-4 py-3 font-bold text-slate-600">
										{book.shelfCount ?? 0}
									</td>
									<td class="px-4 py-3">
										<span
											class="rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase {book.verificationStatus === 'verified'
												? 'bg-accent-subtle text-accent-text'
												: book.verificationStatus === 'pending'
													? 'bg-reward-subtle text-reward-text'
													: 'bg-red-50 text-red-600'}"
										>
											{statusLabel(book.verificationStatus)}
										</span>
									</td>
									<td class="px-4 py-3">
										<div class="flex items-center justify-end gap-1.5">
											<button
												type="button"
												onclick={() => (editingBookId === book.bookId ? (editingBookId = null) : startEdit(book))}
												class="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-600 hover:bg-slate-50"
											>
												{editingBookId === book.bookId ? t(lang, 'Tutup', 'Close') : 'Edit'}
											</button>
											{#if book.verificationStatus !== 'verified'}
												<button
													type="button"
													disabled={busyId === book.bookId}
													onclick={() => moderate(book.bookId, 'verified')}
													class="rounded-lg bg-accent px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-accent-hover disabled:opacity-50"
												>
													{t(lang, 'Verifikasi', 'Verify')}
												</button>
											{:else}
												<button
													type="button"
													disabled={busyId === book.bookId}
													onclick={() => moderate(book.bookId, 'pending')}
													class="rounded-lg border border-slate-200 px-2.5 py-1 text-[11px] font-bold text-slate-500 hover:bg-slate-50 disabled:opacity-50"
												>
													{t(lang, 'Batal Verif', 'Unverify')}
												</button>
											{/if}
											{#if confirmDeleteId === book.bookId}
												<button
													type="button"
													disabled={busyId === book.bookId}
													onclick={() => deleteBookPermanently(book.bookId)}
													class="rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-extrabold text-white hover:bg-red-700"
												>
													{book.shelfCount
														? t(lang, `Hapus (${book.shelfCount} rak)`, `Delete (${book.shelfCount} shelves)`)
														: t(lang, 'Yakin Hapus', 'Confirm')}
												</button>
												<button
													type="button"
													onclick={() => (confirmDeleteId = null)}
													aria-label={t(lang, 'Batal', 'Cancel')}
													class="rounded-lg border border-slate-200 p-1 text-slate-500 hover:bg-slate-50"
												>
													<Icon name="x" class="h-3.5 w-3.5" />
												</button>
											{:else}
												<button
													type="button"
													onclick={() => (confirmDeleteId = book.bookId)}
													class="rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-[11px] font-extrabold text-red-600 hover:bg-red-100"
												>
													{t(lang, 'Hapus', 'Delete')}
												</button>
											{/if}
										</div>
									</td>
								</tr>
								{#if editingBookId === book.bookId}
									<tr class="bg-slate-50">
										<td colspan="6" class="px-4 py-3">
											<div class="grid grid-cols-6 gap-2">
												<input type="text" bind:value={editTitle} aria-label={t(lang, 'Judul', 'Title')} placeholder={t(lang, 'Judul', 'Title')} class="col-span-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold" />
												<input type="text" bind:value={editAuthor} aria-label={t(lang, 'Penulis', 'Author')} placeholder={t(lang, 'Penulis', 'Author')} class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold" />
												<input type="text" bind:value={editPublisher} aria-label={t(lang, 'Penerbit', 'Publisher')} placeholder={t(lang, 'Penerbit', 'Publisher')} class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold" />
												<GenreSelect bind:value={editGenre} {genres} inputClass="bg-white" {lang} />
												<input type="number" min="1" bind:value={editPages} aria-label={t(lang, 'Halaman', 'Pages')} placeholder={t(lang, 'Halaman', 'Pages')} class="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold" />
												<input type="text" bind:value={editIsbn} aria-label="ISBN-13" placeholder={t(lang, 'ISBN-13 (13 digit, opsional)', 'ISBN-13 (13 digits, optional)')} class="col-span-4 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold" />
												<button
													type="button"
													disabled={busyId === book.bookId}
													onclick={() => moderate(book.bookId, book.verificationStatus, true)}
													class="col-span-2 rounded-xl bg-accent py-2 text-xs font-extrabold text-white hover:bg-accent-hover disabled:opacity-50"
												>
													{t(lang, 'Simpan Perubahan', 'Save Edits')}
												</button>
											</div>
										</td>
									</tr>
								{/if}
							{/each}
						</tbody>
					</table>
				</div>

				<!-- Mobile / Tablet Card View -->
				<div class="space-y-2.5 lg:hidden">
					{#each filteredBooks as book (book.bookId)}
						<article class="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
							<div class="space-y-1">
								<div class="flex flex-wrap items-center gap-1.5">
									<span
										class="rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase {book.verificationStatus === 'verified'
											? 'bg-accent-subtle text-accent-text'
											: book.verificationStatus === 'pending'
												? 'bg-reward-subtle text-reward-text'
												: 'bg-red-50 text-red-600'}"
									>
										{statusLabel(book.verificationStatus)}
									</span>
									<span class="text-[11px] font-bold text-slate-400">
										{book.bookId} · {book.pageCount} {t(lang, 'hlm', 'p')} · {book.shelfCount ?? 0} {t(lang, 'rak', 'shelves')}
									</span>
								</div>
								<div class="truncate text-sm font-extrabold text-slate-900">{book.title}</div>
								<div class="truncate text-xs font-semibold text-slate-500">
									{book.author} · {book.publisher} · {book.genre}
								</div>
							</div>

							<div class="flex flex-wrap items-center gap-1.5 border-t border-slate-100 pt-2.5">
								<button
									type="button"
									onclick={() => (editingBookId === book.bookId ? (editingBookId = null) : startEdit(book))}
									class="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
								>
									{editingBookId === book.bookId ? t(lang, 'Tutup', 'Close') : 'Edit'}
								</button>
								{#if book.verificationStatus !== 'verified'}
									<button
										type="button"
										disabled={busyId === book.bookId}
										onclick={() => moderate(book.bookId, 'verified')}
										class="rounded-xl bg-accent px-2.5 py-1.5 text-xs font-extrabold text-white hover:bg-accent-hover disabled:opacity-50"
									>
										{t(lang, 'Verifikasi', 'Verify')}
									</button>
								{:else}
									<button
										type="button"
										disabled={busyId === book.bookId}
										onclick={() => moderate(book.bookId, 'pending')}
										class="rounded-xl border border-slate-200 px-2.5 py-1.5 text-xs font-bold text-slate-500 hover:bg-slate-50 disabled:opacity-50"
									>
										{t(lang, 'Batal Verif', 'Unverify')}
									</button>
								{/if}
								{#if confirmDeleteId === book.bookId}
									<button
										type="button"
										disabled={busyId === book.bookId}
										onclick={() => deleteBookPermanently(book.bookId)}
										class="rounded-xl bg-red-600 px-2.5 py-1.5 text-xs font-extrabold text-white hover:bg-red-700"
									>
										{book.shelfCount
											? t(lang, `Hapus (${book.shelfCount} rak)`, `Delete (${book.shelfCount} shelves)`)
											: t(lang, 'Yakin Hapus', 'Confirm')}
									</button>
									<button
										type="button"
										onclick={() => (confirmDeleteId = null)}
										aria-label={t(lang, 'Batal', 'Cancel')}
										class="rounded-xl border border-slate-200 p-1.5 text-slate-500"
									>
										<Icon name="x" class="h-3.5 w-3.5" />
									</button>
								{:else}
									<button
										type="button"
										onclick={() => (confirmDeleteId = book.bookId)}
										class="rounded-xl border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-extrabold text-red-600 hover:bg-red-100"
									>
										{t(lang, 'Hapus', 'Delete')}
									</button>
								{/if}
							</div>

							{#if editingBookId === book.bookId}
								<div class="grid grid-cols-2 gap-2 border-t border-zinc-100 pt-3">
									<input type="text" bind:value={editTitle} placeholder={t(lang, 'Judul', 'Title')} class="col-span-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold" />
									<input type="text" bind:value={editAuthor} placeholder={t(lang, 'Penulis', 'Author')} class="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold" />
									<input type="text" bind:value={editPublisher} placeholder={t(lang, 'Penerbit', 'Publisher')} class="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold" />
									<GenreSelect bind:value={editGenre} {genres} {lang} />
									<input type="number" min="1" bind:value={editPages} placeholder={t(lang, 'Halaman', 'Pages')} class="rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold" />
									<input type="text" bind:value={editIsbn} placeholder={t(lang, 'ISBN-13 (13 digit, opsional)', 'ISBN-13 (13 digits, optional)')} class="col-span-2 rounded-xl border border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold" />
									<button
										type="button"
										disabled={busyId === book.bookId}
										onclick={() => moderate(book.bookId, book.verificationStatus, true)}
										class="col-span-2 rounded-xl bg-accent py-2 text-xs font-extrabold text-white hover:bg-accent-hover disabled:opacity-50"
									>
										{t(lang, 'Simpan Perubahan Buku', 'Save Book Edits')}
									</button>
								</div>
							{/if}
						</article>
					{/each}
				</div>
			{/if}
		</div>

	<!-- VIEW 3: USERS -->
	{:else if activeTab === 'users'}
		<div class="space-y-4">
			<div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
				<input
					type="search"
					bind:value={userSearch}
					placeholder={t(lang, 'Cari nama, email, atau ID pengguna...', 'Search name, email, or user ID...')}
					class="flex-1 rounded-2xl border-2 border-zinc-200 bg-white px-4 py-2.5 text-xs font-semibold focus:border-accent focus:outline-none"
				/>
				<div class="flex gap-1.5">
					{#each [
						{ id: 'all', label: t(lang, 'Semua', 'All') },
						{ id: 'user', label: t(lang, 'Pembaca', 'Readers') },
						{ id: 'admin', label: 'Admin' }
					] as rf (rf.id)}
						<button
							type="button"
							onclick={() => (userRoleFilter = rf.id as 'all' | 'user' | 'admin')}
							class="rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold transition {userRoleFilter === rf.id
								? 'border-accent bg-accent text-white'
								: 'border-zinc-200 bg-white text-zinc-500 hover:border-zinc-300'}"
						>
							{rf.label}
						</button>
					{/each}
				</div>
			</div>

			{#if filteredUsers.length === 0}
				<div class="rounded-2xl border-2 border-dashed border-zinc-200 bg-white p-8 text-center text-xs font-bold text-zinc-400">
					{t(lang, 'Tidak ada pengguna yang cocok.', 'No users matched your filter.')}
				</div>
			{:else}
				<!-- Desktop Table View -->
				<div class="hidden overflow-hidden rounded-2xl border-2 border-zinc-200 bg-white lg:block">
					<table class="w-full text-left text-xs">
						<thead class="border-b border-zinc-200 bg-zinc-50 text-[11px] font-extrabold text-zinc-500 uppercase">
							<tr>
								<th class="px-4 py-3">{t(lang, 'Pengguna', 'User')}</th>
								<th class="px-4 py-3">{t(lang, 'Peran & Login', 'Role & Auth')}</th>
								<th class="px-4 py-3">{t(lang, 'Aktivitas Baca', 'Reading Activity')}</th>
								<th class="px-4 py-3">{t(lang, 'Bergabung', 'Joined')}</th>
								<th class="px-4 py-3 text-right">{t(lang, 'Aksi', 'Actions')}</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-zinc-100">
							{#each filteredUsers as u (u.userId)}
								<tr class="hover:bg-zinc-50/70">
									<td class="px-4 py-3">
										<div class="font-extrabold text-zinc-900">
											{u.userName}
											{#if u.userId === data.currentUserId}
												<span class="text-[11px] font-bold text-accent">({t(lang, 'Kamu', 'You')})</span>
											{/if}
										</div>
										<div class="text-[11px] font-medium text-zinc-500">{u.userEmail} · {u.userId}</div>
									</td>
									<td class="px-4 py-3">
										<div class="flex items-center gap-1.5">
											<span
												class="rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase {u.role === 'admin'
													? 'bg-reward-subtle text-reward-text'
													: 'bg-slate-100 text-slate-600'}"
											>
												{roleLabel(u.role)}
											</span>
											<span class="rounded-md bg-accent-subtle px-2 py-0.5 text-[10px] font-bold text-accent-text uppercase">
												{u.authMethod}
											</span>
										</div>
									</td>
									<td class="px-4 py-3 font-semibold text-slate-600">
										{#if u.role === 'admin'}
											<span class="text-slate-400">{t(lang, 'Akun Admin', 'Admin Account')}</span>
										{:else}
											<div class="flex items-center gap-3">
												<span class="inline-flex items-center gap-1">
													<Icon name="flame" class="h-3.5 w-3.5 text-reward" />
													{u.streakDays} {t(lang, 'hr', 'd')}
												</span>
												<span class="inline-flex items-center gap-1">
													<Icon name="book-open" class="h-3.5 w-3.5 text-accent" />
													{u.booksCount} {t(lang, 'buku', 'books')}
												</span>
											</div>
										{/if}
									</td>
									<td class="px-4 py-3 text-[11px] font-semibold text-zinc-500">{u.registerDate}</td>
									<td class="px-4 py-3">
										<div class="flex items-center justify-end gap-1.5">
											{#if u.role !== 'admin'}
												<a
													href="/u/{u.userId}"
													class="rounded-lg border border-zinc-200 px-2.5 py-1 text-[11px] font-bold text-zinc-600 hover:bg-zinc-50"
												>
													{t(lang, 'Profil', 'Profile')}
												</a>
											{/if}
											<button
												type="button"
												disabled={busyId === u.userId || u.userId === data.currentUserId}
												onclick={() => toggleUserRole(u.userId, u.role)}
												class="rounded-lg border-2 px-2.5 py-1 text-[11px] font-extrabold transition disabled:opacity-40 {u.role === 'admin'
													? 'border-zinc-200 bg-white text-zinc-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600'
													: 'border-accent bg-accent text-white hover:bg-accent-hover'}"
											>
												{u.role === 'admin' ? t(lang, 'Cabut Admin', 'Revoke Admin') : t(lang, 'Jadikan Admin', 'Make Admin')}
											</button>
										</div>
									</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>

				<!-- Mobile / Tablet Card View -->
				<div class="space-y-2.5 lg:hidden">
					{#each filteredUsers as u (u.userId)}
						<div class="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3">
							<div class="min-w-0 space-y-0.5">
								<div class="flex flex-wrap items-center gap-1.5">
									<span
										class="rounded-md px-2 py-0.5 text-[10px] font-extrabold uppercase {u.role === 'admin'
											? 'bg-reward-subtle text-reward-text'
											: 'bg-slate-100 text-slate-600'}"
									>
										{roleLabel(u.role)}
									</span>
									<span class="rounded-md bg-accent-subtle px-2 py-0.5 text-[10px] font-bold text-accent-text uppercase">
										{u.authMethod}
									</span>
									<span class="text-[11px] font-bold text-slate-400">{u.userId}</span>
								</div>
								<div class="truncate text-sm font-extrabold text-slate-900">
									{u.userName}
									{#if u.userId === data.currentUserId}
										<span class="text-xs font-bold text-accent">({t(lang, 'Kamu', 'You')})</span>
									{/if}
								</div>
								<div class="flex flex-wrap items-center gap-2 text-xs font-semibold text-slate-500">
									<span class="truncate">{u.userEmail}</span>
									{#if u.role !== 'admin'}
										<span class="inline-flex items-center gap-1">
											<Icon name="flame" class="h-3 w-3 text-reward" />
											{u.streakDays} {t(lang, 'hr', 'd')}
										</span>
										<span class="inline-flex items-center gap-1">
											<Icon name="book-open" class="h-3 w-3 text-accent" />
											{u.booksCount} {t(lang, 'buku', 'books')}
										</span>
									{/if}
								</div>
							</div>

							<div class="flex flex-wrap items-center gap-2 border-t border-slate-100 pt-2.5">
								{#if u.role !== 'admin'}
									<a
										href="/u/{u.userId}"
										class="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-slate-50"
									>
										{t(lang, 'Profil', 'Profile')}
									</a>
								{/if}
								<button
									type="button"
									disabled={busyId === u.userId || u.userId === data.currentUserId}
									onclick={() => toggleUserRole(u.userId, u.role)}
									class="rounded-xl border-2 px-3 py-1.5 text-xs font-extrabold transition disabled:opacity-40 {u.role === 'admin'
										? 'border-slate-200 bg-white text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600'
										: 'border-accent bg-accent text-white hover:bg-accent-hover'}"
								>
									{u.role === 'admin' ? t(lang, 'Cabut Admin', 'Revoke Admin') : t(lang, 'Jadikan Admin', 'Make Admin')}
								</button>
							</div>
						</div>
					{/each}
				</div>
			{/if}
		</div>

	<!-- VIEW 4: BADGES -->
	{:else}
		<div class="grid grid-cols-1 gap-5 lg:grid-cols-12">
			<form
				onsubmit={handleCreateBadge}
				class="rounded-2xl border-2 border-zinc-200 bg-white p-5 space-y-3 lg:col-span-5 lg:self-start"
			>
				<h2 class="text-sm font-extrabold text-zinc-900">
					{t(lang, '+ Buat Lencana Pencapaian', '+ Create Achievement Badge')}
				</h2>
				<div class="grid grid-cols-2 gap-2.5">
					<input
						type="text"
						required
						bind:value={badgeName}
						placeholder={t(lang, 'Nama lencana (mis. Klub 100 Halaman)', 'Badge name (e.g. Century Club)')}
						class="col-span-2 rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold focus:border-accent focus:bg-white focus:outline-none"
					/>
					<input
						type="text"
						required
						bind:value={badgeDesc}
						placeholder={t(lang, 'Deskripsi', 'Description')}
						class="col-span-2 rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold focus:border-accent focus:bg-white focus:outline-none"
					/>
					<select
						bind:value={badgeCriteriaType}
						class="rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-bold text-zinc-800 focus:border-accent focus:bg-white focus:outline-none"
					>
						<option value="streak_days">{t(lang, 'Hari Streak', 'Streak Days')}</option>
						<option value="books_finished">{t(lang, 'Buku Selesai', 'Books Finished')}</option>
						<option value="pages_read">{t(lang, 'Halaman Dibaca', 'Pages Read')}</option>
					</select>
					<input
						type="number"
						min="1"
						required
						bind:value={badgeCriteriaValue}
						placeholder={t(lang, 'Nilai target', 'Target value')}
						class="rounded-xl border-2 border-zinc-200 bg-zinc-50 px-3 py-2 text-xs font-semibold focus:border-accent focus:bg-white focus:outline-none"
					/>
				</div>
				<button
					type="submit"
					disabled={isCreatingBadge}
					class="w-full rounded-xl bg-accent py-2.5 text-xs font-extrabold text-white uppercase hover:bg-accent-hover disabled:opacity-50"
				>
					{isCreatingBadge ? t(lang, 'Membuat...', 'Creating...') : t(lang, '+ Tambah Lencana', '+ Add Badge')}
				</button>
			</form>

			<div class="space-y-2.5 lg:col-span-7">
				{#if data.badges.length === 0}
					<div class="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-8 text-center text-xs font-bold text-slate-400">
						{t(lang, 'Belum ada lencana pencapaian. Buat lencana pertama di formulir samping.', 'No achievement badges yet. Create your first badge using the form.')}
					</div>
				{:else}
					{#each data.badges as badge (badge.badgeId)}
						<div class="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs">
							<div class="min-w-0">
								<div class="flex flex-wrap items-center gap-1.5">
									<span class="rounded-md bg-reward-subtle px-2 py-0.5 text-[10px] font-extrabold text-reward-text uppercase">
										{criteriaLabel(badge.criteriaType)} ≥ {badge.criteriaValue}
									</span>
									<span class="text-[11px] font-bold text-slate-400">
										{badge.badgeId} · {badge.unlockedCount} {t(lang, 'terbuka', 'unlocked')}
									</span>
								</div>
								<div class="mt-0.5 flex items-center gap-1.5 truncate text-sm font-extrabold text-slate-900">
									<Icon name="award" class="h-4 w-4 shrink-0 text-reward" />
									<span class="truncate">{badge.badgeName}</span>
								</div>
								<div class="truncate text-xs font-medium text-slate-500">{badge.description}</div>
							</div>

							<div class="shrink-0">
								{#if confirmDeleteId === badge.badgeId}
									<div class="flex items-center gap-1">
										<button
											type="button"
											disabled={busyId === badge.badgeId}
											onclick={() => deleteBadge(badge.badgeId)}
											class="rounded-xl bg-red-600 px-2.5 py-1.5 text-xs font-extrabold text-white"
										>
											{badge.unlockedCount
												? t(lang, `Hapus (${badge.unlockedCount})`, `Delete (${badge.unlockedCount})`)
												: t(lang, 'Yakin', 'Confirm')}
										</button>
										<button
											type="button"
											onclick={() => (confirmDeleteId = null)}
											aria-label={t(lang, 'Batal', 'Cancel')}
											class="rounded-xl border border-slate-200 p-1.5 text-slate-500"
										>
											<Icon name="x" class="h-3.5 w-3.5" />
										</button>
									</div>
								{:else}
									<button
										type="button"
										onclick={() => (confirmDeleteId = badge.badgeId)}
										class="rounded-xl border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-extrabold text-red-600 hover:bg-red-100"
									>
										{t(lang, 'Hapus', 'Delete')}
									</button>
								{/if}
							</div>
						</div>
					{/each}
				{/if}
			</div>
		</div>
	{/if}
</div>

<!-- Create Official Book Modal -->
{#if showCreateModal}
	<div
		role="dialog"
		aria-modal="true"
		aria-labelledby="create-book-modal-title"
		class="fixed inset-0 z-50 flex items-center justify-center p-4"
	>
		<button
			type="button"
			aria-label={t(lang, 'Tutup modal', 'Close modal')}
			onclick={() => {
				showCreateModal = false;
				createError = null;
			}}
			class="fixed inset-0 bg-black/45"
		></button>

		<form
			onsubmit={handleCreateOfficial}
			class="relative z-10 w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-6 shadow-xl space-y-3.5"
		>
			<div class="flex items-center justify-between">
				<h2 id="create-book-modal-title" class="text-base font-extrabold text-slate-900">
					{t(lang, 'Tambah Buku Resmi Terverifikasi', 'Add Official Verified Book')}
				</h2>
				<button
					type="button"
					onclick={() => {
						showCreateModal = false;
						createError = null;
					}}
					aria-label={t(lang, 'Tutup modal', 'Close modal')}
					class="rounded-lg border border-slate-200 p-1.5 text-slate-500 hover:bg-slate-50"
				>
					<Icon name="x" class="h-4 w-4" />
				</button>
			</div>

			{#if createError}
				<div class="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-bold text-red-700">
					<Icon name="alert-triangle" class="h-4 w-4 shrink-0" />
					<span>{createError}</span>
				</div>
			{/if}

			<input
				type="text"
				required
				aria-label={t(lang, 'Judul buku', 'Book title')}
				bind:value={newTitle}
				placeholder={t(lang, 'Judul buku *', 'Book title *')}
				class="w-full rounded-xl border-2 border-slate-200 bg-slate-50 px-3.5 py-2.5 text-sm font-semibold focus:border-accent focus:bg-white focus:outline-none"
			/>
			<div class="grid grid-cols-2 gap-2.5">
				<input
					type="text"
					required
					aria-label={t(lang, 'Penulis', 'Author')}
					bind:value={newAuthor}
					placeholder={t(lang, 'Penulis *', 'Author *')}
					class="rounded-xl border-2 border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold focus:border-accent focus:bg-white focus:outline-none"
				/>
				<input
					type="text"
					required
					aria-label={t(lang, 'Penerbit', 'Publisher')}
					bind:value={newPublisher}
					placeholder={t(lang, 'Penerbit *', 'Publisher *')}
					class="rounded-xl border-2 border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold focus:border-accent focus:bg-white focus:outline-none"
				/>
				<GenreSelect
					bind:value={newGenre}
					{genres}
					required={true}
					placeholder={t(lang, 'Genre *', 'Genre *')}
					{lang}
				/>
				<input
					type="number"
					min="1"
					required
					aria-label={t(lang, 'Jumlah halaman', 'Page count')}
					bind:value={newPages}
					placeholder={t(lang, 'Jumlah halaman *', 'Page count *')}
					class="rounded-xl border-2 border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold focus:border-accent focus:bg-white focus:outline-none"
				/>
			</div>
			<input
				type="text"
				aria-label="ISBN-13"
				bind:value={newIsbn}
				placeholder={t(lang, 'ISBN-13 (13 digit, opsional)', 'ISBN-13 (13 digits, optional)')}
				class="w-full rounded-xl border-2 border-slate-200 bg-slate-50 px-3 py-2 text-xs font-semibold focus:border-accent focus:bg-white focus:outline-none"
			/>
			<div class="flex gap-2 pt-1">
				<button
					type="button"
					onclick={() => {
						showCreateModal = false;
						createError = null;
					}}
					class="rounded-xl border-2 border-slate-200 bg-white px-4 py-2.5 text-xs font-extrabold text-slate-600 hover:bg-slate-50"
				>
					{t(lang, 'Batal', 'Cancel')}
				</button>
				<button
					type="submit"
					disabled={isCreating}
					class="flex-1 rounded-xl bg-accent py-2.5 text-xs font-extrabold text-white uppercase hover:bg-accent-hover disabled:opacity-50"
				>
					{isCreating ? t(lang, 'Menambahkan...', 'Adding book...') : t(lang, '+ Terbitkan Buku Terverifikasi', '+ Publish Verified Book')}
				</button>
			</div>
		</form>
	</div>
{/if}
