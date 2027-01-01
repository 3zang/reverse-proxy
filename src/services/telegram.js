const DEFAULT_UPSTREAM = 'https://api.telegram.org';
const DEFAULT_WHITELIST = ['/bot', '/file'];

function parseUpstream(value) {
  const raw = typeof value === 'string' && value.trim() ? value.trim() : DEFAULT_UPSTREAM;
  try {
    return new URL(raw);
  } catch {
    throw new Error('TELEGRAM_UPSTREAM must be a valid URL.');
  }
}

function getWhitelist(env) {
  if (typeof env.TELEGRAM_WHITELIST !== 'string' || !env.TELEGRAM_WHITELIST.trim()) {
    return DEFAULT_WHITELIST;
  }

  const values = env.TELEGRAM_WHITELIST
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);

  return values.length ? values : DEFAULT_WHITELIST;
}

function isAllowed(pathname, whitelist) {
  return whitelist.some((prefix) => pathname.startsWith(prefix));
}

export async function handleTelegram(request, env = {}) {
  const url = new URL(request.url);

  if (!isAllowed(url.pathname, getWhitelist(env))) {
    return new Response('Not Authorization', { status: 401 });
  }

  const upstream = parseUpstream(env.TELEGRAM_UPSTREAM);
  const target = new URL(url.pathname + url.search, upstream);
  const headers = new Headers(request.headers);
  headers.delete('host');

  const init = {
    method: request.method,
    headers,
    redirect: 'follow',
  };

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body;
  }

  return fetch(target.toString(), init);
}