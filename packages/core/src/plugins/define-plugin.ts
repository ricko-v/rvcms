import { ConfigError } from '../errors.js';
import type { RVCMSPlugin, RVCMSPluginRoute } from '../types/plugin.js';

export function definePlugin(plugin: RVCMSPlugin): RVCMSPlugin {
  return plugin;
}

export function normalizePluginRoutePath(rawPath: string): string {
  if (typeof rawPath !== 'string') {
    throw new ConfigError('Plugin route path must be a string.');
  }
  const trimmed = rawPath.trim();
  if (!trimmed) {
    throw new ConfigError('Plugin route path cannot be empty.');
  }
  if (trimmed.includes('\\')) {
    throw new ConfigError(
      `Invalid plugin route path "${rawPath}": backslashes are not allowed.`,
    );
  }
  const withLeadingSlash = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  const collapsed = withLeadingSlash.replace(/\/{2,}/g, '/');
  const rawSegments = collapsed.split('/').filter(Boolean);
  for (const seg of rawSegments) {
    if (seg === '.' || seg === '..') {
      throw new ConfigError(
        `Invalid plugin route path "${rawPath}": path traversal segments are not allowed.`,
      );
    }
    let decoded = seg;
    try {
      decoded = decodeURIComponent(seg);
    } catch {
      throw new ConfigError(
        `Invalid plugin route path "${rawPath}": malformed URI encoding.`,
      );
    }
    if (
      decoded === '.' ||
      decoded === '..' ||
      decoded.includes('/') ||
      decoded.includes('\\')
    ) {
      throw new ConfigError(
        `Invalid plugin route path "${rawPath}": unsafe path segment "${seg}".`,
      );
    }
  }
  if (rawSegments.length === 0) {
    return '/';
  }
  return `/${rawSegments.join('/')}`;
}

export function matchPluginRoute(
  routes: RVCMSPluginRoute[],
  method: string,
  subSegments: string[],
): { route: RVCMSPluginRoute; params: Record<string, string> } | null {
  for (const seg of subSegments) {
    if (seg === '.' || seg === '..' || seg.includes('\\') || seg.includes('/')) {
      return null;
    }
    let decoded = seg;
    try {
      decoded = decodeURIComponent(seg);
    } catch {
      return null;
    }
    if (
      decoded === '.' ||
      decoded === '..' ||
      decoded.includes('/') ||
      decoded.includes('\\')
    ) {
      return null;
    }
  }

  const normalizedMethod = method.toUpperCase();
  const exactMethodRoutes: RVCMSPluginRoute[] = [];
  const wildcardMethodRoutes: RVCMSPluginRoute[] = [];

  for (const route of routes) {
    if (route.method === '*') {
      wildcardMethodRoutes.push(route);
    } else if (route.method.toUpperCase() === normalizedMethod) {
      exactMethodRoutes.push(route);
    }
  }

  const candidates = [...exactMethodRoutes, ...wildcardMethodRoutes];

  for (const route of candidates) {
    const normalizedPath = normalizePluginRoutePath(route.path);
    const patternSegments =
      normalizedPath === '/' ? [] : normalizedPath.slice(1).split('/');

    if (patternSegments.length !== subSegments.length) {
      continue;
    }

    const params: Record<string, string> = {};
    let matched = true;

    for (let i = 0; i < patternSegments.length; i++) {
      const patternSeg = patternSegments[i]!;
      const actualSeg = subSegments[i]!;
      if (patternSeg.startsWith(':') && patternSeg.length > 1) {
        const paramName = patternSeg.slice(1);
        try {
          params[paramName] = decodeURIComponent(actualSeg);
        } catch {
          matched = false;
          break;
        }
      } else if (patternSeg !== actualSeg) {
        matched = false;
        break;
      }
    }

    if (matched) {
      return { route, params };
    }
  }

  return null;
}
