import assert from 'node:assert/strict';
import test from 'node:test';

import { handleRequest } from '../src/index.js';
import { parseRoutes, resolveService, RouteConfigError } from '../src/routes.js';

const originalFetch = globalThis.fetch;

const serviceVars = {
  DOCKER_HOSTS: 'docker.example.com',
  TELEGRAM_HOSTS: 'tg.example.com',
  GITHUB_HOSTS: 'git.example.com',
  FISH_HOSTS: 'fish.example.com,audio.example.com',
};

function withFetch(t, implementation) {
  globalThis.fetch = implementation;
  t.after(() => {
    globalThis.fetch = originalFetch;
  });
}

test('per-service plaintext variables map hosts to services and normalize hostnames', () => {
  const env = serviceVars;
  const routes = parseRoutes(env);

  assert.equal(routes.get('docker.example.com'), 'docker');
  assert.equal(routes.get('tg.example.com'), 'telegram');
  assert.equal(routes.get('git.example.com'), 'github');
  assert.equal(routes.get('fish.example.com'), 'fish');
  assert.equal(routes.get('audio.example.com'), 'fish');
  assert.equal(resolveService('DOCKER.EXAMPLE.COM.', env), 'docker');
});

test('per-service host variables support multiple comma-separated hosts', () => {
  const env = {
    DOCKER_HOSTS: 'docker-a.example.com, docker-b.example.com',
    TELEGRAM_HOSTS: 'tg.example.com',
    GITHUB_HOSTS: 'git.example.com',
    FISH_HOSTS: 'fish.example.com,audio.example.com',
  };

  assert.equal(resolveService('docker-a.example.com', env), 'docker');
  assert.equal(resolveService('docker-b.example.com', env), 'docker');
  assert.equal(resolveService('tg.example.com', env), 'telegram');
  assert.equal(resolveService('git.example.com', env), 'github');
  assert.equal(resolveService('fish.example.com', env), 'fish');
  assert.equal(resolveService('audio.example.com', env), 'fish');
});

test('missing route configuration is reported as a configuration error', () => {
  assert.throws(
    () => resolveService('docker.example.com', {}),
    (error) => error instanceof RouteConfigError && error.code === 'MISSING_ROUTE_CONFIG'
  );
});

test('a host cannot be assigned to two services', () => {
  assert.throws(
    () => parseRoutes({
      DOCKER_HOSTS: 'shared.example.com',
      TELEGRAM_HOSTS: 'shared.example.com',
    }),
    (error) => error instanceof RouteConfigError && error.code === 'DUPLICATE_HOST'
  );
});

test('ROUTE_MAP is not used for routing', () => {
  assert.throws(
    () => resolveService('docker.example.com', {
      ROUTE_MAP: JSON.stringify({ 'docker.example.com': 'docker' }),
    }),
    (error) => error instanceof RouteConfigError && error.code === 'MISSING_ROUTE_CONFIG'
  );
});

test('requests without route configuration return 503', async () => {
  const response = await handleRequest(new Request('https://docker.example.com/'), {});
  assert.equal(response.status, 503);
});

test('unknown hosts return 404', async () => {
  const response = await handleRequest(
    new Request('https://unknown.example.com/'),
    serviceVars
  );
  assert.equal(response.status, 404);
});

test('Docker root page uses the request host instead of a hard-coded domain', async () => {
  const response = await handleRequest(
    new Request('https://mirror.example.com/'),
    { DOCKER_HOSTS: 'mirror.example.com' }
  );
  const body = await response.text();

  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type'), /^text\/html/);
  assert.match(body, /https:\/\/mirror\.example\.com/);
  assert.match(body, /docker pull mirror\.example\.com\/_\/hello-world/);
  assert.doesNotMatch(body, /docker\.anyhub\.us\.kg/);
});

test('Docker registry root returns a mirror auth challenge', async (t) => {
  withFetch(t, async (url) => {
    assert.equal(url, 'https://registry-1.docker.io/v2/');
    return new Response('unauthorized', {
      status: 401,
      headers: { 'WWW-Authenticate': 'Bearer realm="https://auth.docker.io/token",service="registry.docker.io"' },
    });
  });

  const response = await handleRequest(
    new Request('https://docker.example.com/v2/'),
    serviceVars
  );

  assert.equal(response.status, 401);
  assert.equal(
    response.headers.get('www-authenticate'),
    'Bearer realm="https://docker.example.com/v2/auth",service="cloudflare-docker-proxy"'
  );
});

test('Docker auth endpoint requests a library-scoped token for the short image name', async (t) => {
  const calls = [];
  withFetch(t, async (url, init) => {
    calls.push({ url, init });
    if (url === 'https://registry-1.docker.io/v2/') {
      return new Response('unauthorized', {
        status: 401,
        headers: { 'WWW-Authenticate': 'Bearer realm="https://auth.docker.io/token",service="registry.docker.io"' },
      });
    }

    return new Response(JSON.stringify({ token: 'test-token' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  });

  const response = await handleRequest(
    new Request('https://docker.example.com/v2/auth?scope=repository%3A_%2Fhello-world%3Apull&account=test'),
    serviceVars
  );

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { token: 'test-token' });
  assert.equal(calls.length, 2);

  const tokenUrl = new URL(calls[1].url);
  assert.equal(tokenUrl.origin + tokenUrl.pathname, 'https://auth.docker.io/token');
  assert.equal(tokenUrl.searchParams.get('account'), 'test');
  assert.equal(tokenUrl.searchParams.get('service'), 'registry.docker.io');
  assert.equal(tokenUrl.searchParams.get('scope'), 'repository:library/hello-world:pull');
});

test('Docker short image paths redirect to the library namespace', async () => {
  const response = await handleRequest(
    new Request('https://docker.example.com/v2/_/hello-world/manifests/latest'),
    serviceVars
  );

  assert.equal(response.status, 301);
  assert.equal(
    response.headers.get('location'),
    'https://docker.example.com/v2/library/hello-world/manifests/latest'
  );
});

test('Docker Hub blob redirects are fetched inside the Worker', async (t) => {
  const calls = [];
  withFetch(t, async (url) => {
    calls.push(url);
    if (url.startsWith('https://registry-1.docker.io/')) {
      return new Response(null, {
        status: 307,
        headers: { location: 'https://production.cloudflare.docker.com/blob?signed=1' },
      });
    }

    return new Response('blob-content', { status: 200 });
  });

  const response = await handleRequest(
    new Request('https://docker.example.com/v2/library/hello-world/blobs/sha256:abc'),
    serviceVars
  );

  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'blob-content');
  assert.deepEqual(calls, [
    'https://registry-1.docker.io/v2/library/hello-world/blobs/sha256:abc',
    'https://production.cloudflare.docker.com/blob?signed=1',
  ]);
});

test('Telegram route rejects paths outside the whitelist', async () => {
  const response = await handleRequest(
    new Request('https://tg.example.com/'),
    serviceVars
  );

  assert.equal(response.status, 401);
});

test('Telegram route forwards allowed requests to api.telegram.org', async (t) => {
  let captured;
  withFetch(t, async (url, init) => {
    captured = { url, init };
    return new Response('ok', { status: 200 });
  });

  const response = await handleRequest(
    new Request('https://tg.example.com/bot123/getMe?offset=1', {
      method: 'POST',
      headers: { 'x-test': 'value', host: 'tg.example.com' },
      body: 'payload',
    }),
    serviceVars
  );

  assert.equal(response.status, 200);
  assert.equal(captured.url, 'https://api.telegram.org/bot123/getMe?offset=1');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.headers.get('x-test'), 'value');
  assert.equal(captured.init.headers.has('host'), false);
});

test('GitHub route redirects ?q= queries to the configured host', async () => {
  const response = await handleRequest(
    new Request('https://git.example.com/?q=https://github.com/user/repo/archive/main.zip'),
    serviceVars
  );

  assert.equal(response.status, 301);
  assert.equal(
    response.headers.get('location'),
    'https://git.example.com/https://github.com/user/repo/archive/main.zip'
  );
});

test('GitHub route proxies release files and removes CSP headers', async (t) => {
  let capturedUrl;
  withFetch(t, async (url) => {
    capturedUrl = url;
    return new Response('release-data', {
      status: 200,
      headers: {
        'content-security-policy': "default-src 'none'",
        'x-upstream': 'yes',
      },
    });
  });

  const response = await handleRequest(
    new Request('https://git.example.com/https://github.com/user/repo/releases/download/v1/app.zip'),
    serviceVars
  );

  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'release-data');
  assert.equal(capturedUrl, 'https://github.com/user/repo/releases/download/v1/app.zip');
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
  assert.equal(response.headers.has('content-security-policy'), false);
});

test('GitHub blob paths use raw URLs by default and jsDelivr when enabled', async (t) => {
  const calls = [];
  withFetch(t, async (url) => {
    calls.push(url);
    return new Response('file', { status: 200 });
  });

  const rawResponse = await handleRequest(
    new Request('https://git.example.com/https://github.com/user/repo/blob/main/README.md'),
    serviceVars
  );
  assert.equal(rawResponse.status, 200);
  assert.equal(calls[0], 'https://github.com/user/repo/raw/main/README.md');

  const redirectResponse = await handleRequest(
    new Request('https://git.example.com/https://github.com/user/repo/blob/main/README.md'),
    { ...serviceVars, GITHUB_JSDELIVR: '1' }
  );
  assert.equal(redirectResponse.status, 302);
  assert.equal(
    redirectResponse.headers.get('location'),
    'https://cdn.jsdelivr.net/gh/user/repo@main/README.md'
  );
});

test('GitHub route rewrites GitHub redirects back through the proxy', async (t) => {
  withFetch(t, async () => new Response(null, {
    status: 302,
    headers: { location: 'https://github.com/user/repo/releases/download/v1/app.zip' },
  }));

  const response = await handleRequest(
    new Request('https://git.example.com/https://github.com/user/repo/releases/download/v1/app.zip'),
    serviceVars
  );

  assert.equal(response.status, 302);
  assert.equal(
    response.headers.get('location'),
    '/https://github.com/user/repo/releases/download/v1/app.zip'
  );
});

test('GitHub CORS preflight is handled locally', async () => {
  const response = await handleRequest(
    new Request('https://git.example.com/https://github.com/user/repo/releases/download/v1/app.zip', {
      method: 'OPTIONS',
      headers: { 'access-control-request-headers': 'range' },
    }),
    serviceVars
  );

  assert.equal(response.status, 204);
  assert.equal(response.headers.get('access-control-allow-origin'), '*');
});

test('domain mapping can change at runtime without code changes', async () => {
  const env = {
    DOCKER_HOSTS: 'new-docker.example.net',
    TELEGRAM_HOSTS: 'new-tg.example.net',
    GITHUB_HOSTS: 'new-git.example.net',
  };

  const response = await handleRequest(
    new Request('https://new-docker.example.net/'),
    env
  );

  assert.equal(response.status, 200);
  assert.match(await response.text(), /new-docker\.example\.net/);
});

test('Fish route forwards requests to api.fish.audio', async (t) => {
  let captured;
  withFetch(t, async (url, init) => {
    captured = {
      url,
      init,
      body: init.body ? await new Response(init.body).text() : null,
    };
    return new Response('fish-ok', { status: 200 });
  });

  const response = await handleRequest(
    new Request('https://audio.example.com/v1/tts?format=mp3', {
      method: 'POST',
      headers: {
        host: 'audio.example.com',
        'content-type': 'application/json',
        'x-test': 'value',
      },
      body: '{"text":"hello"}',
    }),
    serviceVars
  );

  assert.equal(response.status, 200);
  assert.equal(await response.text(), 'fish-ok');
  assert.equal(captured.url, 'https://api.fish.audio/v1/tts?format=mp3');
  assert.equal(captured.init.method, 'POST');
  assert.equal(captured.init.redirect, 'follow');
  assert.equal(captured.init.headers.get('host'), 'api.fish.audio');
  assert.equal(captured.init.headers.get('content-type'), 'application/json');
  assert.equal(captured.init.headers.get('x-test'), 'value');
  assert.equal(captured.body, '{"text":"hello"}');
});
