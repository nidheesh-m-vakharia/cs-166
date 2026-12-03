import { writable } from 'svelte/store';

type User = { id: number; email: string; display_name: string };

const TOKEN_KEY = 'ffucr_token';
const USER_KEY = 'ffucr_user';

function readUser() {
	if (typeof localStorage === 'undefined') return null;
	const raw = localStorage.getItem(USER_KEY);
	if (!raw) return null;
	try {
		return JSON.parse(raw);
	} catch {
		return null;
	}
}

export const currentUser = writable(readUser());

export function getToken() {
	if (typeof localStorage === 'undefined') return null;
	return localStorage.getItem(TOKEN_KEY);
}

export function saveSession(token: string, user: User) {
	localStorage.setItem(TOKEN_KEY, token);
	localStorage.setItem(USER_KEY, JSON.stringify(user));
	currentUser.set(user);
}

export function saveSessionUser(user: User) {
	localStorage.setItem(USER_KEY, JSON.stringify(user));
	currentUser.set(user);
}

export function clearSession() {
	localStorage.removeItem(TOKEN_KEY);
	localStorage.removeItem(USER_KEY);
	currentUser.set(null);
}

export function errorMessage(error: unknown) {
	return error instanceof Error ? error.message : 'Something went wrong.';
}

export async function api(path: string, options: { method?: string; body?: unknown } = {}): Promise<any> {
	const headers: Record<string, string> = {};
	if (options.body !== undefined) headers['Content-Type'] = 'application/json';
	const token = getToken();
	if (token) headers.Authorization = `Bearer ${token}`;

	let response: Response;
	try {
		response = await fetch(path, {
			method: options.method ?? (options.body !== undefined ? 'POST' : 'GET'),
			headers,
			body: options.body !== undefined ? JSON.stringify(options.body) : undefined
		});
	} catch {
		throw new Error('Cannot reach the server.');
	}

	const raw = await response.text();
	let data: any = null;
	if (raw) {
		try {
			data = JSON.parse(raw);
		} catch {
			throw new Error('The server sent an unexpected response.');
		}
	}

	if (response.status === 401 && !path.startsWith('/api/auth/login')) {
		clearSession();
		window.location.assign('/login');
		throw new Error('Please log in again.');
	}
	if (!response.ok) throw new Error(data?.error || 'Request failed.');
	return data;
}
