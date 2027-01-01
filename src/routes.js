const SUPPORTED_SERVICES = new Set(['docker', 'telegram', 'github']);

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

function addHost(routes, rawHost, rawService) {
  const host = normalizeHost(rawHost);
  const service = typeof rawService === 'string' ? rawService.trim().toLowerCase() : '';

  if (!host) return;

  if (!SUPPORTED_SERVICES.has(service)) {
    throw new RouteConfigError(
      `Unsupported service "${rawService}" for host "${rawHost}". Use docker, telegram, or github.`,
      'UNSUPPORTED_SERVICE'
    );
  }

  routes.set(host, service);
}

function parseHostList(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== 'string') return [];

  const trimmed = value.trim();
  if (!trimmed) return [];

  if (trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) return parsed;
    } catch {
      // Fall through to comma-separated parsing.
    }
  }

  return trimmed.split(/[\s,]+/).filter(Boolean);
}

/**
 * Parse route configuration from Worker variables or secrets.
 *
 * Supported formats:
 *   ROUTE_MAP={"docker.example.com":"docker","tg.example.com":"telegram"}
 *   DOCKER_HOSTS=docker.example.com,docker2.example.com
 *   TELEGRAM_HOSTS=tg.example.com
 *   GITHUB_HOSTS=git.example.com
 */
export function parseRoutes(env = {}) {
  const routes = new Map();

  for (const [variableName, service] of [
    ['DOCKER_HOSTS', 'docker'],
    ['TELEGRAM_HOSTS', 'telegram'],
    ['GITHUB_HOSTS', 'github'],
  ]) {
    for (const host of parseHostList(env[variableName])) {
      addHost(routes, host, service);
    }
  }

  if (env.ROUTE_MAP !== undefined && env.ROUTE_MAP !== null && env.ROUTE_MAP !== '') {
    let routeMap = env.ROUTE_MAP;

    if (typeof routeMap === 'string') {
      try {
        routeMap = JSON.parse(routeMap);
      } catch {
        throw new RouteConfigError('ROUTE_MAP must be valid JSON.', 'INVALID_ROUTE_MAP');
      }
    }

    if (!routeMap || typeof routeMap !== 'object' || Array.isArray(routeMap)) {
      throw new RouteConfigError('ROUTE_MAP must be a JSON object mapping hostnames to services.', 'INVALID_ROUTE_MAP');
    }

    for (const [host, service] of Object.entries(routeMap)) {
      addHost(routes, host, service);
    }
  }

  return routes;
}

export function resolveService(hostname, env = {}) {
  const routes = parseRoutes(env);

  if (!routes.size) {
    throw new RouteConfigError(
      'No routes configured. Set ROUTE_MAP or DOCKER_HOSTS / TELEGRAM_HOSTS / GITHUB_HOSTS.',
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

export { SUPPORTED_SERVICES };