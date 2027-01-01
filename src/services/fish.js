const FISH_UPSTREAM_HOST = 'api.fish.audio';

export async function handleFish(request) {
  const url = new URL(request.url);
  url.hostname = FISH_UPSTREAM_HOST;
  url.protocol = 'https:';

  const headers = new Headers(request.headers);
  headers.delete('host');
  headers.set('host', FISH_UPSTREAM_HOST);

  const init = {
    method: request.method,
    headers,
    redirect: 'follow',
  };

  if (request.method !== 'GET' && request.method !== 'HEAD') {
    init.body = request.body;
  }

  return fetch(url.toString(), init);
}
