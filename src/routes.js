import { SERVICES } from './services/registry.js';

export const SUPPORTED_SERVICES = new Set(Object.keys(SERVICES));

export class RouteConfigError extends Error {
  constructor(message, code = 'INVALID_ROUTE_CONFIG') {
    super(message);
    this.name = 'RouteConfigError';
    this.code = code;
  }
}

function normalizeHost(value) {
  if (typeof value !== 'string') return '';

  let host = value.trim().toLowerCase();
  if (!host) return '';

  if (host.includes('://')) {
    try {
      host = new URL(host).hostname;
    } catch {
      return '';
    }
  } else {
    host = host.split('/')[0].split('?')[0].split('#')[0];
    host = host.replace(/:\d+$/, '');
  }

  return host.replace(/\.$/, '');
}

function addHost(routes, rawHost, service) {
  const host = normalizeHost(rawHost);

  if (!host) return;

  if (!SUPPORTED_SERVICES.has(service)) {
    throw new RouteConfigError(
      `Unsupported service "${service}". Use one of: ${[...SUPPORTED_SERVICES].join(', ')}.`,
      'UNSUPPORTED_SERVICE'
    );
  }

  const existing = routes.get(host);
  if (existing && existing !== service) {
    throw new RouteConfigError(
      `Host "${host}" is configured for both "${existing}" and "${service}".`,
      'DUPLICATE_HOST'
    );
  }

  routes.set(host, service);
}

function parseHostList(value) {
  if (typeof value !== 'string') return [];

  return value
    .split(/[\s,]+/)
    .map((host) => host.trim())
    .filter(Boolean);
}

/**
 * Parse route configuration from one plaintext variable per service.
 *
 * Examples:
 *   DOCKER_HOSTS=docker.example.com
 *   TELEGRAM_HOSTS=tg.example.com
 *   GITHUB_HOSTS=git.example.com
 *   FISH_HOSTS=fish.example.com,audio.example.com
 *
 * A variable can contain multiple comma-separated hostnames. New services are
 * added through the service registry and their own host variable.
 */
export function parseRoutes(env = {}) {
  const routes = new Map();

  for (const [service, config] of Object.entries(SERVICES)) {
    for (const host of parseHostList(env[config.envVar])) {
      addHost(routes, host, service);
    }
  }

  return routes;
}

export function resolveService(hostname, env = {}) {
  const routes = parseRoutes(env);

  if (!routes.size) {
    throw new RouteConfigError(
      'No routes configured. Set one or more service variables, for example DOCKER_HOSTS=docker.example.com.',
      'MISSING_ROUTE_CONFIG'
    );
  }

  const host = normalizeHost(hostname);

  if (!host) {
    throw new RouteConfigError('Request hostname is missing.', 'MISSING_HOSTNAME');
  }

  return routes.get(host) || null;
}

export function getConfiguredRoutes(env = {}) {
  return parseRoutes(env);
}
