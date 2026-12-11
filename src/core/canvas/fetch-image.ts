const DEFAULT_TIMEOUT_MS = 5000;
const DEFAULT_MAX_BYTES = 8 * 1024 * 1024;

export interface FetchImageOptions {
	timeoutMs?: number;
	maxBytes?: number;
	fetchFn?: typeof fetch;
}

/** Downloads an image with a timeout and a size cap. Never throws; returns null on any failure. */
export async function fetchImage(
	url: string,
	opts: FetchImageOptions = {},
): Promise<Buffer | null> {
	const {
		timeoutMs = DEFAULT_TIMEOUT_MS,
		maxBytes = DEFAULT_MAX_BYTES,
		fetchFn = fetch,
	} = opts;
	let parsed: URL;
	try {
		parsed = new URL(url);
	} catch {
		return null;
	}
	if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;

	const controller = new AbortController();
	const timer = setTimeout(() => controller.abort(), timeoutMs);
	try {
		const res = await fetchFn(url, { signal: controller.signal });
		const reject = async (): Promise<null> => {
			await res.body?.cancel().catch(() => undefined);
			return null;
		};
		if (!res.ok) return reject();
		if (!res.headers.get('content-type')?.toLowerCase().startsWith('image/'))
			return reject();
		const declared = Number(res.headers.get('content-length'));
		if (Number.isFinite(declared) && declared > maxBytes) return reject();
		if (!res.body) return null;

		const chunks: Uint8Array[] = [];
		let total = 0;
		const reader = res.body.getReader();
		for (;;) {
			const { done, value } = await reader.read();
			if (done) break;
			total += value.byteLength;
			if (total > maxBytes) {
				await reader.cancel().catch(() => undefined);
				return null;
			}
			chunks.push(value);
		}
		return Buffer.concat(chunks);
	} catch {
		return null;
	} finally {
		clearTimeout(timer);
	}
}

const SUCCESS_TTL_MS = 10 * 60 * 1000;
const FAILURE_TTL_MS = 60 * 1000;
const MAX_ENTRIES = 20;

const cache = new Map<string, { value: Buffer | null; expiresAt: number }>();
const inFlight = new Map<string, Promise<Buffer | null>>();

/** Clears the background cache (used by tests). */
export function clearImageCache(): void {
	cache.clear();
	inFlight.clear();
}

/** Like fetchImage, but cached: 10 minutes on success, 1 minute on failure, 20 entries max. */
export async function fetchBackground(url: string): Promise<Buffer | null> {
	const hit = cache.get(url);
	if (hit && hit.expiresAt > Date.now()) return hit.value;
	cache.delete(url);

	const pending = inFlight.get(url);
	if (pending) return pending;
	const request = fetchImage(url)
		.then((value) => {
			cache.delete(url);
			cache.set(url, {
				value,
				expiresAt: Date.now() + (value ? SUCCESS_TTL_MS : FAILURE_TTL_MS),
			});
			while (cache.size > MAX_ENTRIES) {
				const oldest = cache.keys().next().value;
				if (oldest === undefined) break;
				cache.delete(oldest);
			}
			return value;
		})
		.finally(() => {
			if (inFlight.get(url) === request) inFlight.delete(url);
		});
	inFlight.set(url, request);
	return request;
}
