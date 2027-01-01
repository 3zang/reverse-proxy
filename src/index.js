import { getConfiguredRoutes, resolveService, RouteConfigError } from './routes.js';
import { SERVICES } from './services/registry.js';

function textResponse(message, status) {
  return new Response(message, {
    status,
    headers: {
      'content-type': 'text/plain; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

export async function handleRequest(request, env = {}) {
  const url = new URL(request.url);
  let service;

  try {
    service = resolveService(url.hostname, env);
  } catch (error) {
    if (error instanceof RouteConfigError) {
      return textResponse(error.message, error.code === 'MISSING_ROUTE_CONFIG' ? 503 : 500);
    }
    throw error;
  }

  if (!service) {
    return textResponse(`No service is configured for host "${url.hostname}".`, 404);
  }

  const handler = SERVICES[service]?.handler;
  if (!handler) {
    return textResponse(`No handler is registered for service "${service}".`, 500);
  }

  try {
    return await handler(request, env);
  } catch (error) {
    console.error(`[${service}] request failed`, error);
    return textResponse(`Upstream request failed for service "${service}".`, 502);
  }
}

export default {
  async fetch(request, env = {}) {
    return handleRequest(request, env);
  },
};

export { getConfiguredRoutes, resolveService, RouteConfigError };
