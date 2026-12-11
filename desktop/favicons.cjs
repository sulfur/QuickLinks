const MAX_ICON_BYTES = 192 * 1024;
const MAX_HTML_BYTES = 96 * 1024;
const MAX_ACTIVE = 4;
const MAX_PENDING = 48;
const MAX_CACHE_ENTRIES = 96;
const CACHE_TTL = 30 * 60_000;
const MISS_TTL = 30_000;
const TIMEOUT = 4_500;

const IMAGE_ACCEPT = 'image/png,image/svg+xml,image/vnd.microsoft.icon,image/x-icon,image/gif';
const PNG_SIGNATURE = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function isIconOrigin(value) {
  if (typeof value !== 'string' || value.length > 512) return false;
  const url = URL.parse(value);
  return Boolean(url && ['https:', 'http:'].includes(url.protocol) && url.origin === value);
}

function cancelBody(response) {
  response.body?.cancel().catch(() => {});
}

async function fetchSameOrigin(url, accept, signal) {
  const origin = url.origin;
  for (let redirects = 0; redirects <= 2; redirects++) {
    const response = await fetch(url, {
      headers: {accept},
      redirect: 'manual',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
      signal
    });
    if (response.ok) return {response, url};
    cancelBody(response);
    if (![301, 302, 303, 307, 308].includes(response.status)) return null;
    const location = response.headers.get('location');
    const next = location && URL.parse(location, url);
    if (!next || next.origin !== origin || next.username || next.password) return null;
    url = next;
  }
  return null;
}

async function limitedBody(response, limit, truncate = false) {
  if (!response.body || (!truncate && Number(response.headers.get('content-length')) > limit)) {
    cancelBody(response);
    return null;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const {done, value} = await reader.read();
      if (done) return Buffer.concat(chunks, bytes);
      const available = limit - bytes;
      if (value.byteLength > available) {
        if (!truncate) return null;
        chunks.push(value.subarray(0, available));
        return Buffer.concat(chunks, limit);
      }
      chunks.push(value);
      bytes += value.byteLength;
    }
  } finally {
    reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function imageType(bytes, declaredType) {
  if (bytes.length >= 24 && bytes.subarray(0, 8).equals(PNG_SIGNATURE)) {
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    return width > 0 && width <= 512 && height > 0 && height <= 512 ? 'image/png' : null;
  }
  if (bytes.length >= 22 && bytes.readUInt32LE(0) === 0x00010000 && bytes.readUInt16LE(4) > 0) {
    return 'image/x-icon';
  }
  if (bytes.length >= 13 && /^GIF8[79]a$/.test(bytes.toString('ascii', 0, 6))) {
    const width = bytes.readUInt16LE(6);
    const height = bytes.readUInt16LE(8);
    return width > 0 && width <= 512 && height > 0 && height <= 512 ? 'image/gif' : null;
  }
  if (declaredType === 'image/svg+xml') {
    // The renderer displays this exclusively as an image, with navigation blocked.
    const svg = bytes.toString('utf8').replace(/<!--[^]*?-->/g, '').trim();
    if (/^(?:<\?xml[^>]*>\s*)?<svg[\s>]/i.test(svg) && !/<!doctype|<!entity/i.test(svg)) {
      return 'image/svg+xml';
    }
  }
  return null;
}

async function loadIcon(url, signal) {
  const result = await fetchSameOrigin(url, IMAGE_ACCEPT, signal);
  if (!result) return null;
  const {response} = result;
  const contentType = response.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (contentType === 'text/html') {
    cancelBody(response);
    return null;
  }
  const bytes = await limitedBody(response, MAX_ICON_BYTES);
  const type = bytes && imageType(bytes, contentType);
  return type ? `data:${type};base64,${bytes.toString('base64')}` : null;
}

function declaredIcons(html, pageUrl) {
  const htmlWithNoComments = html.replace(/<!--[^]*?-->/g, '');
  const urls = new Map();
  for (const [tag] of htmlWithNoComments.matchAll(/<link(?=\s|>)(?:"[^"]*"|'[^']*'|[^'">])*>/gi)) {
    const attributes = new Map();
    for (const [_, key, doubleQuoted, singleQuoted, plain] of tag.matchAll(/([^\s=<>]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>\x60]+))/g)) {
      attributes.set(key.toLowerCase(), doubleQuoted ?? singleQuoted ?? plain);
    }
    const rel = attributes.get('rel')?.toLowerCase().split(/\s+/) ?? [];
    if (!rel.includes('icon') && !rel.includes('apple-touch-icon')) continue;
    const href = attributes.get('href');
    const url = href && URL.parse(href.replace(/&amp;/gi, '&'), pageUrl);
    if (!url || url.origin !== pageUrl.origin || url.username || url.password) continue;
    if (url.pathname === '/favicon.ico' && !url.search) continue;
    url.hash = '';
    urls.set(url.href, url);
    if (urls.size === 3) break;
  }
  return urls.values();
}

async function retrieveIcon(origin, lockSignal) {
  const signal = AbortSignal.any([lockSignal, AbortSignal.timeout(TIMEOUT)]);
  const defaultIcon = await loadIcon(new URL('/favicon.ico', origin), signal);
  if (defaultIcon) return defaultIcon;

  const result = await fetchSameOrigin(new URL('/', origin), 'text/html', signal);
  if (!result) return null;
  if (!result.response.headers.get('content-type')?.toLowerCase().includes('text/html')) {
    cancelBody(result.response);
    return null;
  }
  const html = await limitedBody(result.response, MAX_HTML_BYTES, true);
  if (!html) return null;
  for (const url of declaredIcons(html.toString('utf8'), result.url)) {
    const icon = await loadIcon(url, signal);
    if (icon) return icon;
  }
  return null;
}

class FaviconService {
  #controller = new AbortController();
  #cache = new Map();
  #inflight = new Map();
  #waiting = [];
  #active = 0;

  get(origin) {
    if (!isIconOrigin(origin)) return Promise.resolve(null);
    const cached = this.#cache.get(origin);
    if (cached?.expires > Date.now()) return Promise.resolve(cached.icon);
    this.#cache.delete(origin);
    if (this.#inflight.has(origin)) return this.#inflight.get(origin);
    if (this.#waiting.length >= MAX_PENDING) return Promise.resolve(null);

    const task = new Promise(resolve => this.#waiting.push({origin, resolve}));
    this.#inflight.set(origin, task);
    this.#pump();
    return task;
  }

  clear() {
    this.#controller.abort();
    this.#controller = new AbortController();
    for (const {resolve} of this.#waiting) resolve(null);
    this.#waiting = [];
    this.#cache.clear();
    this.#inflight.clear();
  }

  #pump() {
    while (this.#active < MAX_ACTIVE && this.#waiting.length) {
      const {origin, resolve} = this.#waiting.shift();
      this.#active++;
      void this.#run(origin, resolve);
    }
  }

  async #run(origin, resolve) {
    const {signal} = this.#controller;
    let icon = null;
    try {
      icon = await retrieveIcon(origin, signal);
    } catch {
      // Offline, TLS, timeout, and unsupported format all fall back to the link glyph.
    } finally {
      if (!signal.aborted) {
        this.#inflight.delete(origin);
        this.#cache.set(origin, {icon, expires: Date.now() + (icon ? CACHE_TTL : MISS_TTL)});
        if (this.#cache.size > MAX_CACHE_ENTRIES) this.#cache.delete(this.#cache.keys().next().value);
      }
      resolve(signal.aborted ? null : icon);
      this.#active--;
      this.#pump();
    }
  }
}

module.exports = {FaviconService};
