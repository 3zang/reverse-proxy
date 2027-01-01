const DEFAULT_ASSET_URL = 'https://hunshcn.github.io/gh-proxy/';
const DEFAULT_PREFIX = '/';

/** @type {RequestInit} */
const PREFLIGHT_INIT = {
  status: 204,
  headers: new Headers({
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'GET,POST,PUT,PATCH,TRACE,DELETE,HEAD,OPTIONS',
    'access-control-max-age': '1728000',
  }),
};

const exp1 = /^(?:https?:\/\/)?github\.com\/.+?\/.+?\/(?:releases|archive)\/.*$/i;
const exp2 = /^(?:https?:\/\/)?github\.com\/.+?\/.+?\/(?:blob|raw)\/.*$/i;
const exp3 = /^(?:https?:\/\/)?github\.com\/.+?\/.+?\/(?:info|git-).*$/i;
const exp4 = /^(?:https?:\/\/)?raw\.(?:githubusercontent|github)\.com\/.+?\/.+?\/.+?\/.+$/i;
const exp5 = /^(?:https?:\/\/)?gist\.(?:githubusercontent|github)\.com\/.+?\/.+?\/.+$/i;
const exp6 = /^(?:https?:\/\/)?github\.com\/.+?\/.+?\/tags.*$/i;

function makeRes(body, status = 200, headers = {}) {
  headers['access-control-allow-origin'] = '*';
  return new Response(body, { status, headers });
}

function newUrl(urlStr) {
  try {
    return new URL(urlStr);
  } catch {
    return null;
  }
}

function checkUrl(value) {
  if (typeof value !== 'string') return false;
  return [exp1, exp2, exp3, exp4, exp5, exp6].some((pattern) => value.search(pattern) === 0);
}

function getPrefix(env) {
  const raw = typeof env.GITHUB_PREFIX === 'string' && env.GITHUB_PREFIX.trim()
    ? env.GITHUB_PREFIX.trim()
    : DEFAULT_PREFIX;

  return raw.startsWith('/') ? raw : `/${raw}`;
}

function getAssetUrl(env) {
  const raw = typeof env.GITHUB_ASSET_URL === 'string' && env.GITHUB_ASSET_URL.trim()
    ? env.GITHUB_ASSET_URL.trim()
    : DEFAULT_ASSET_URL;

  return raw.endsWith('/') ? raw : `${raw}/`;
}

function getWhitelist(env) {
  if (typeof env.GITHUB_WHITELIST !== 'string' || !env.GITHUB_WHITELIST.trim()) {
    return [];
  }

  const trimmed = env.GITHUB_WHITELIST.trim();
  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return parsed.filter((item) => typeof item === 'string' && item);
      }
    } catch {
      // Fall through to comma-separated parsing.
    }
  }

  return trimmed.split(/[\s,]+/).filter(Boolean);
}

function useJsDelivr(env) {
  return ['1', 'true', 'yes', 'on'].includes(String(env.GITHUB_JSDELIVR || '').trim().toLowerCase());
}

async function fetchHandler(req, env) {
  const urlObj = new URL(req.url);
  const prefix = getPrefix(env);
  let path = urlObj.searchParams.get('q');

  if (path) {
    return Response.redirect(urlObj.origin + prefix + path, 301);
  }

  // Cloudflare collapses duplicate slashes in paths, so reconstruct the target URL.
  path = urlObj.href.substring(urlObj.origin.length + prefix.length).replace(/^https?:\/+/, 'https://');

  if (
    path.search(exp1) === 0 ||
    path.search(exp5) === 0 ||
    path.search(exp6) === 0 ||
    path.search(exp3) === 0 ||
    path.search(exp4) === 0
  ) {
    return httpHandler(req, path, env);
  }

  if (path.search(exp2) === 0) {
    if (useJsDelivr(env)) {
      const newUrl = path
        .replace('/blob/', '@')
        .replace(/^(?:https?:\/\/)?github\.com/, 'https://cdn.jsdelivr.net/gh');
      return Response.redirect(newUrl, 302);
    }

    path = path.replace('/blob/', '/raw/');
    return httpHandler(req, path, env);
  }

  return fetch(getAssetUrl(env) + path);
}

function httpHandler(req, pathname, env) {
  const reqHdrRaw = req.headers;

  if (req.method === 'OPTIONS' && reqHdrRaw.has('access-control-request-headers')) {
    return new Response(null, PREFLIGHT_INIT);
  }

  const reqHdrNew = new Headers(reqHdrRaw);
  reqHdrNew.delete('host');

  let urlStr = pathname;
  const whiteList = getWhitelist(env);
  const flag = !whiteList.length || whiteList.some((item) => urlStr.includes(item));

  if (!flag) {
    return new Response('blocked', { status: 403 });
  }

  if (urlStr.startsWith('github')) {
    urlStr = `https://${urlStr}`;
  }

  const urlObj = newUrl(urlStr);
  if (!urlObj) {
    return new Response('Invalid GitHub URL.', { status: 400 });
  }

  /** @type {RequestInit} */
  const reqInit = {
    method: req.method,
    headers: reqHdrNew,
    redirect: 'manual',
  };

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    reqInit.body = req.body;
  }

  return proxy(urlObj, reqInit, env, 0);
}

async function proxy(urlObj, reqInit, env, redirectDepth) {
  if (!urlObj) {
    return new Response('Invalid redirect URL.', { status: 502 });
  }

  if (redirectDepth > 5) {
    return new Response('Too many upstream redirects.', { status: 502 });
  }

  const res = await fetch(urlObj.href, reqInit);
  const resHdrOld = res.headers;
  const resHdrNew = new Headers(resHdrOld);
  const status = res.status;

  if (resHdrNew.has('location')) {
    const location = resHdrNew.get('location');
    if (!location) {
      return new Response(res.body, { status, headers: resHdrNew });
    }

    const absoluteLocation = new URL(location, urlObj).href;

    if (checkUrl(absoluteLocation)) {
      resHdrNew.set('location', getPrefix(env) + absoluteLocation);
    } else {
      reqInit.redirect = 'follow';
      return proxy(new URL(absoluteLocation), reqInit, env, redirectDepth + 1);
    }
  }

  resHdrNew.set('access-control-expose-headers', '*');
  resHdrNew.set('access-control-allow-origin', '*');

  resHdrNew.delete('content-security-policy');
  resHdrNew.delete('content-security-policy-report-only');
  resHdrNew.delete('clear-site-data');

  return new Response(res.body, {
    status,
    headers: resHdrNew,
  });
}

export async function handleGithub(request, env = {}) {
  return fetchHandler(request, env);
}