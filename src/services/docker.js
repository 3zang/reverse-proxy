import { renderDockerPage } from './docker-page.js';

const DEFAULT_UPSTREAM = 'https://registry-1.docker.io';
const DOCKER_HUB_HOST = 'registry-1.docker.io';
const REGISTRY_ACTIONS = new Set(['manifests', 'blobs', 'tags', 'referrers']);

function getUpstream(env) {
  const raw = typeof env.DOCKER_UPSTREAM === 'string' && env.DOCKER_UPSTREAM.trim()
    ? env.DOCKER_UPSTREAM.trim()
    : DEFAULT_UPSTREAM;

  try {
    return new URL(raw);
  } catch {
    throw new Error('DOCKER_UPSTREAM must be a valid URL.');
  }
}

function isDockerHub(upstream) {
  return upstream.hostname === DOCKER_HUB_HOST;
}

function parseAuthenticate(header) {
  const params = {};
  const re = /([a-zA-Z0-9_-]+)="((?:\\.|[^"\\])*)"/g;
  let match;

  while ((match = re.exec(header))) {
    params[match[1].toLowerCase()] = match[2].replace(/\\(.)/g, '$1');
  }

  if (!params.realm) {
    throw new Error(`Invalid WWW-Authenticate header: ${header}`);
  }

  return {
    realm: params.realm,
    service: params.service || '',
  };
}

function normalizeScope(scope, dockerHub) {
  if (!scope || !dockerHub) return scope;

  return scope
    .split(/\s+/)
    .map((part) => {
      const match = /^repository:([^:]+):(.+)$/.exec(part);
      if (!match) return part;

      let repository = match[1];
      if (repository.startsWith('_/')) {
        repository = `library/${repository.slice(2)}`;
      } else if (!repository.includes('/')) {
        repository = `library/${repository}`;
      }

      return `repository:${repository}:${match[2]}`;
    })
    .join(' ');
}

function normalizeRegistryPath(pathname) {
  const parts = pathname.split('/');

  if (parts[1] !== 'v2' || parts.length < 3) return pathname;

  if (parts[2] === '_') {
    parts[2] = 'library';
    return parts.join('/');
  }

  if (parts[2] && parts[2] !== 'library' && REGISTRY_ACTIONS.has(parts[3])) {
    parts.splice(2, 0, 'library');
    return parts.join('/');
  }

  return pathname;
}

function responseUnauthorized(url) {
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
  });
  headers.set(
    'WWW-Authenticate',
    `Bearer realm="${url.protocol}//${url.host}/v2/auth",service="cloudflare-docker-proxy"`
  );

  return new Response(JSON.stringify({ message: 'UNAUTHORIZED' }), {
    status: 401,
    headers,
  });
}

function forwardedHeaders(request) {
  const headers = new Headers(request.headers);
  headers.delete('host');
  return headers;
}

async function fetchUpstreamRoot(request, upstream) {
  const headers = new Headers();
  const authorization = request.headers.get('authorization');
  if (authorization) headers.set('authorization', authorization);

  return fetch(new URL('/v2/', upstream).toString(), {
    method: 'GET',
    headers,
    redirect: 'follow',
  });
}

async function handleV2Root(request, url, upstream) {
  const response = await fetchUpstreamRoot(request, upstream);

  if (response.status === 401) {
    return responseUnauthorized(url);
  }

  return response;
}

async function handleV2Auth(request, url, upstream, dockerHub) {
  const rootResponse = await fetchUpstreamRoot(request, upstream);

  if (rootResponse.status !== 401) {
    return rootResponse;
  }

  const authenticateHeader = rootResponse.headers.get('www-authenticate');
  if (!authenticateHeader) {
    return rootResponse;
  }

  const authenticate = parseAuthenticate(authenticateHeader);
  const tokenUrl = new URL(authenticate.realm);

  for (const [key, value] of url.searchParams) {
    if (key !== 'scope' && key !== 'service') {
      tokenUrl.searchParams.append(key, value);
    }
  }

  if (authenticate.service) {
    tokenUrl.searchParams.set('service', authenticate.service);
  }

  const scope = normalizeScope(url.searchParams.get('scope'), dockerHub);
  if (scope) {
    tokenUrl.searchParams.set('scope', scope);
  }

  const headers = new Headers();
  for (const name of ['authorization', 'accept', 'user-agent']) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  return fetch(tokenUrl.toString(), {
    method: 'GET',
    headers,
    redirect: 'follow',
  });
}

async function proxyRegistryRequest(request, url, upstream, dockerHub) {
  const target = new URL(url.pathname + url.search, upstream);
  const headers = forwardedHeaders(request);

  const init = {
    method: request.method,
    headers,
    redirect: dockerHub ? 'manual' : 'follow',
  };

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body;
  }

  const response = await fetch(target.toString(), init);

  if (response.status === 401) {
    return responseUnauthorized(url);
  }

  // Docker Hub returns a signed blob URL. Fetch it inside the Worker so clients
  // only see the configured mirror domain.
  if (dockerHub && response.status === 307) {
    const location = response.headers.get('location');
    if (location) {
      return fetch(new URL(location, target).toString(), {
        method: 'GET',
        redirect: 'follow',
      });
    }
  }

  return response;
}

export async function handleDocker(request, env = {}) {
  const url = new URL(request.url);

  if (url.pathname === '/' || url.pathname === '/index.html') {
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', {
        status: 405,
        headers: { Allow: 'GET, HEAD' },
      });
    }

    return new Response(renderDockerPage(url.host), {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
      },
    });
  }

  if (url.pathname === '/favicon.ico') {
    return new Response(null, { status: 204 });
  }

  if (url.pathname !== '/v2' && !url.pathname.startsWith('/v2/')) {
    return new Response(JSON.stringify({ error: 'Not Found' }), {
      status: 404,
      headers: { 'content-type': 'application/json; charset=utf-8' },
    });
  }

  const upstream = getUpstream(env);
  const dockerHub = isDockerHub(upstream);

  if (url.pathname === '/v2' || url.pathname === '/v2/') {
    return handleV2Root(request, url, upstream);
  }

  if (url.pathname === '/v2/auth' || url.pathname === '/v2/token') {
    return handleV2Auth(request, url, upstream, dockerHub);
  }

  if (dockerHub) {
    const normalizedPath = normalizeRegistryPath(url.pathname);
    if (normalizedPath !== url.pathname) {
      const redirectUrl = new URL(url);
      redirectUrl.pathname = normalizedPath;
      return Response.redirect(redirectUrl, 301);
    }
  }

  return proxyRegistryRequest(request, url, upstream, dockerHub);
}