import { json, redirect } from '@sveltejs/kit';
import type { Handle } from '@sveltejs/kit/hooks';
import { AVATAR_COOKIE, normalizeAvatar } from '$lib/avatar';
import { LANG_COOKIE, normalizeLang } from '$lib/i18n';
import { clearSessionCookie, findUserById, readSessionUserId } from '$lib/server/auth';

export const handle: Handle = async ({ event, resolve }) => {
	event.locals.lang = normalizeLang(event.cookies.get(LANG_COOKIE));
	event.locals.avatar = normalizeAvatar(event.cookies.get(AVATAR_COOKIE));
	const userId = readSessionUserId(event.cookies);

	if (userId) {
		try {
			const user = await findUserById(userId);
			if (user) {
				event.locals.user = user;
			} else {
				clearSessionCookie(event.cookies);
				event.locals.user = null;
			}
		} catch (err) {
			console.error('[kutubuku/auth] Failed to resolve session user:', err);
			event.locals.user = null;
		}
	} else {
		event.locals.user = null;
	}

	const path = event.url.pathname;
	const isAuthRoute = path === '/auth' || path.startsWith('/auth/');
	const isPublicGuestRoute =
		path === '/' ||
		path === '/catalog' ||
		path.startsWith('/u/') ||
		isAuthRoute;
	const isOnboardingRoute = path === '/onboarding';
	const isAdminRoute = path === '/admin' || path.startsWith('/admin/');
	const isAdminApiRoute = path.startsWith('/api/admin/');
	const isApiRoute = path.startsWith('/api/');

	if (!event.locals.user) {
		if (isApiRoute) {
			return json({ ok: false, error: 'Unauthorized' }, { status: 401 });
		}
		if (!isPublicGuestRoute) {
			redirect(303, '/auth');
		}
	} else if (event.locals.user.role === 'admin') {
		const isAdminRestrictedApi =
			path.startsWith('/api/books') ||
			path.startsWith('/api/sessions') ||
			path.startsWith('/api/schedule') ||
			path.startsWith('/api/sobat') ||
			path.startsWith('/api/settings') ||
			path.startsWith('/api/ai');
		if (isAdminRestrictedApi) {
			return json(
				{ ok: false, error: 'Forbidden: Admin accounts cannot access reader endpoints' },
				{ status: 403 }
			);
		}

		if (path === '/settings' || path.startsWith('/settings/')) {
			redirect(303, '/admin/settings');
		}

		const isAdminRedirectPage =
			path === '/' ||
			path.startsWith('/shelf') ||
			path.startsWith('/ai') ||
			path.startsWith('/books') ||
			path.startsWith('/planner') ||
			path.startsWith('/sobat') ||
			path.startsWith('/profile') ||
			path === '/catalog' ||
			path === '/onboarding' ||
			path === '/auth';
		if (isAdminRedirectPage) {
			redirect(303, '/admin');
		}
	} else {
		if (isAdminApiRoute) {
			return json({ ok: false, error: 'Forbidden: Admin access required' }, { status: 403 });
		}
		if (isAdminRoute) {
			redirect(303, '/');
		}
		if (
			!event.locals.user.onboarded &&
			!isOnboardingRoute &&
			!isAuthRoute &&
			!isApiRoute &&
			!path.startsWith('/u/')
		) {
			redirect(303, '/onboarding');
		}
		if (event.locals.user.onboarded && (path === '/auth' || path === '/onboarding')) {
			redirect(303, '/');
		}
	}

	return resolve(event, {
		transformPageChunk: ({ html }) => html.replace('%lang%', event.locals.lang)
	});
};
