import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
	clearImageCache,
	fetchBackground,
	fetchImage,
} from '../../../src/core/canvas/fetch-image.js';

const png = (body: BodyInit = new Uint8Array([1, 2, 3])) =>
	new Response(body, { headers: { 'content-type': 'image/png' } });

describe('fetchImage', () => {
	it('returns the bytes of an image response', async () => {
		const f = async () => png();
		expect(
			await fetchImage('https://x/a.png', { fetchFn: f as typeof fetch }),
		).toEqual(Buffer.from([1, 2, 3]));
	});

	it('rejects non-images, errors, big bodies and bad protocols', async () => {
		const html = async () =>
			new Response('x', { headers: { 'content-type': 'text/html' } });
		const notFound = async () =>
			new Response('x', {
				status: 404,
				headers: { 'content-type': 'image/png' },
			});
		const big = async () => png(new Uint8Array(20));
		const boom = async () => {
			throw new Error('net');
		};
		expect(
			await fetchImage('https://x', { fetchFn: html as typeof fetch }),
		).toBeNull();
		expect(
			await fetchImage('https://x', { fetchFn: notFound as typeof fetch }),
		).toBeNull();
		expect(
			await fetchImage('https://x', {
				fetchFn: big as typeof fetch,
				maxBytes: 10,
			}),
		).toBeNull();
		expect(
			await fetchImage('https://x', { fetchFn: boom as typeof fetch }),
		).toBeNull();
		expect(await fetchImage('file:///etc/passwd')).toBeNull();
		expect(await fetchImage('not a url')).toBeNull();
	});

	it('rejects early when content-length exceeds the limit', async () => {
		const f = async () =>
			new Response(new Uint8Array(3), {
				headers: { 'content-type': 'image/png', 'content-length': '999' },
			});
		expect(
			await fetchImage('https://x', {
				fetchFn: f as typeof fetch,
				maxBytes: 10,
			}),
		).toBeNull();
	});

	it('gives up after the timeout', async () => {
		const slow = (_: unknown, init?: RequestInit) =>
			new Promise<Response>((_, rej) =>
				init?.signal?.addEventListener('abort', () =>
					rej(new Error('aborted')),
				),
			);
		expect(
			await fetchImage('https://x', {
				fetchFn: slow as typeof fetch,
				timeoutMs: 20,
			}),
		).toBeNull();
	});
});

describe('fetchBackground', () => {
	beforeEach(() => {
		clearImageCache();
		vi.useRealTimers();
	});

	it('caches successes and failures', async () => {
		const ok = vi.fn(async () => png());
		const fetchSpy = vi
			.spyOn(globalThis, 'fetch')
			.mockImplementation(ok as unknown as typeof fetch);
		expect(await fetchBackground('https://x/1.png')).toEqual(
			Buffer.from([1, 2, 3]),
		);
		expect(await fetchBackground('https://x/1.png')).toEqual(
			Buffer.from([1, 2, 3]),
		);
		expect(ok).toHaveBeenCalledTimes(1);
		fetchSpy.mockRestore();
	});

	it('expires failures after one minute and evicts beyond 20 entries', async () => {
		vi.useFakeTimers();
		const calls = vi.fn(async () => new Response('x', { status: 500 }));
		const fetchSpy = vi
			.spyOn(globalThis, 'fetch')
			.mockImplementation(calls as unknown as typeof fetch);
		expect(await fetchBackground('https://x/bad')).toBeNull();
		expect(await fetchBackground('https://x/bad')).toBeNull();
		expect(calls).toHaveBeenCalledTimes(1);
		vi.advanceTimersByTime(61_000);
		expect(await fetchBackground('https://x/bad')).toBeNull();
		expect(calls).toHaveBeenCalledTimes(2);

		for (let i = 0; i < 21; i++) await fetchBackground(`https://x/e${i}`);
		const before = calls.mock.calls.length;
		await fetchBackground('https://x/e20'); // newest, still cached
		expect(calls.mock.calls.length).toBe(before);
		await fetchBackground('https://x/e0'); // oldest, evicted
		expect(calls.mock.calls.length).toBe(before + 1);
		fetchSpy.mockRestore();
	});

	it('shares one request between concurrent calls', async () => {
		const ok = vi.fn(async () => png());
		const fetchSpy = vi
			.spyOn(globalThis, 'fetch')
			.mockImplementation(ok as unknown as typeof fetch);
		const [a, b, c] = await Promise.all([
			fetchBackground('https://x/same.png'),
			fetchBackground('https://x/same.png'),
			fetchBackground('https://x/same.png'),
		]);
		expect(ok).toHaveBeenCalledTimes(1);
		expect(a).toBe(b);
		expect(b).toBe(c);
		fetchSpy.mockRestore();
	});
});
