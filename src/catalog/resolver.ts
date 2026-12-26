import { lookup } from 'node:dns/promises';
import { isIP } from 'node:net';
import type { ResolvedAgentCard, ResolveProfileResult } from './types.js';

const MAX_REDIRECTS = 3;
const MAX_BODY_BYTES = 512 * 1024;
const FETCH_TIMEOUT_MS = 6_000;

export interface LookupAddress {
  address: string;
  family: number;
}

export type LookupFn = (hostname: string) => Promise<LookupAddress[]>;

export interface ResolveOptions {
  fetchFn?: typeof fetch;
  lookupFn?: LookupFn;
  timeoutMs?: number;
}

export class SsrfBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SsrfBlockedError';
  }
}

export class ResolveInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ResolveInputError';
  }
}

const defaultLookup: LookupFn = async (hostname: string) => {
  const results = await lookup(hostname, { all: true });
  return results.map(item => ({ address: item.address, family: item.family }));
};

export function isBlockedIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase().replace(/^\[|\]$/gu, '');
  const version = isIP(ip);

  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some(n => !Number.isInteger(n) || n < 0 || n > 255)) {
      return true;
    }
    const [a = 0, b = 0] = parts;
    if (a === 0) return true; // 0.0.0.0/8 unspecified
    if (a === 10) return true; // 10.0.0.0/8 RFC1918
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 CGNAT
    if (a === 127) return true; // 127.0.0.0/8 loopback
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 link-local / cloud metadata
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 RFC1918
    if (a === 192 && b === 0 && parts[2] === 0) return true; // 192.0.0.0/24 IETF protocol
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 RFC1918
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 benchmarking
    if (a >= 224) return true; // multicast & reserved
    return false;
  }

  if (version === 6) {
    if (ip === '::' || ip === '::1') return true;
    if (ip.startsWith('fc') || ip.startsWith('fd')) return true; // fc00::/7 ULA
    if (ip.startsWith('fe8') || ip.startsWith('fe9') || ip.startsWith('fea') || ip.startsWith('feb')) {
      return true; // fe80::/10 link-local
    }
    if (ip.startsWith('ff')) return true; // multicast
    if (ip.startsWith('::ffff:')) {
      const mapped = ip.slice('::ffff:'.length);
      if (isIP(mapped) === 4) {
        return isBlockedIp(mapped);
      }
      const hexParts = mapped.split(':');
      if (hexParts.length === 2) {
        const hi = Number.parseInt(hexParts[0] ?? '', 16);
        const lo = Number.parseInt(hexParts[1] ?? '', 16);
        if (Number.isFinite(hi) && Number.isFinite(lo)) {
          const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
          return isBlockedIp(ipv4);
        }
      }
      return true;
    }
    return false;
  }

  return true;
}

export async function assertSafePublicUrl(rawUrl: string, lookupFn: LookupFn = defaultLookup): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new ResolveInputError('URL must be a valid absolute http(s) URL');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new SsrfBlockedError(`Blocked disallowed URL scheme: ${parsed.protocol}`);
  }

  if (parsed.username || parsed.password) {
    throw new SsrfBlockedError('Blocked URL containing embedded credentials');
  }

  const hostname = parsed.hostname.toLowerCase().replace(/^\[|\]$/gu, '');
  if (!hostname) {
    throw new ResolveInputError('URL hostname is missing');
  }

  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal') ||
    hostname === 'metadata.google.internal'
  ) {
    throw new SsrfBlockedError(`Blocked local or internal hostname: ${hostname}`);
  }

  if (isIP(hostname) !== 0) {
    if (isBlockedIp(hostname)) {
      throw new SsrfBlockedError(`Blocked private or non-routable IP address: ${hostname}`);
    }
    return parsed;
  }

  let resolved: LookupAddress[];
  try {
    resolved = await lookupFn(hostname);
  } catch {
    throw new SsrfBlockedError(`Unable to resolve public hostname: ${hostname}`);
  }

  if (!resolved.length) {
    throw new SsrfBlockedError(`Hostname did not resolve to any IP address: ${hostname}`);
  }

  for (const record of resolved) {
    if (isBlockedIp(record.address)) {
      throw new SsrfBlockedError(`Blocked hostname resolving to non-public IP (${record.address})`);
    }
  }

  return parsed;
}

export async function resolveSolidProfile(
  rawUrl: string,
  options: ResolveOptions = {}
): Promise<ResolveProfileResult> {
  const fetchFn = options.fetchFn ?? fetch;
  const lookupFn = options.lookupFn ?? defaultLookup;
  const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS;
  const fetchedUrls: string[] = [];
  const warnings: string[] = [];

  const initialUrl = await assertSafePublicUrl(rawUrl, lookupFn);
  const primary = await safeFetch(initialUrl.toString(), fetchFn, lookupFn, timeoutMs, fetchedUrls);

  const contentType = primary.contentType;
  const baseUrl = primary.finalUrl;
  const extracted = parseProfileDocument(primary.body, contentType, baseUrl, primary.linkHeaders);

  const result: ResolveProfileResult = {
    requestedUrl: initialUrl.toString(),
    resolvedUrl: baseUrl,
    fetchedAt: new Date().toISOString(),
    contentType,
    ...(extracted.webId ? { webId: extracted.webId } : {}),
    ...(extracted.name ? { name: extracted.name } : {}),
    ...(extracted.avatar ? { avatar: extracted.avatar } : {}),
    storage: extracted.storage,
    oidcIssuer: extracted.oidcIssuer,
    inbox: extracted.inbox,
    publicTypeIndex: extracted.publicTypeIndex,
    privateTypeIndex: extracted.privateTypeIndex,
    registrySet: extracted.registrySet,
    agentCards: extracted.agentCards,
    fetchedUrls,
    warnings
  };

  if (extracted.privateTypeIndex.length > 0) {
    warnings.push('Detected privateTypeIndex pointer only; private containers are never fetched.');
  }

  const candidateStorageDesc = extracted.storageDescriptionUrl ?? (
    extracted.storage[0]
      ? new URL('.well-known/solid', ensureTrailingSlash(extracted.storage[0])).toString()
      : new URL('/.well-known/solid', baseUrl).toString()
  );

  if (candidateStorageDesc && candidateStorageDesc !== baseUrl) {
    try {
      await assertSafePublicUrl(candidateStorageDesc, lookupFn);
      const sd = await safeFetch(candidateStorageDesc, fetchFn, lookupFn, Math.min(timeoutMs, 4000), fetchedUrls);
      const sdTitle = extractFirstLiteral(sd.body, ['dcterms:title', 'schema:name', 'name']);
      result.storageDescription = {
        url: sd.finalUrl,
        available: true,
        contentType: sd.contentType,
        ...(sdTitle ? { title: sdTitle } : {})
      };
    } catch (error) {
      if (error instanceof SsrfBlockedError) {
        warnings.push(`Skipped storage description fetch (${error.message}).`);
      } else {
        result.storageDescription = {
          url: candidateStorageDesc,
          available: false
        };
      }
    }
  }

  return result;
}

interface SafeFetchResponse {
  finalUrl: string;
  contentType: string;
  body: string;
  linkHeaders: string[];
}

async function safeFetch(
  startUrl: string,
  fetchFn: typeof fetch,
  lookupFn: LookupFn,
  timeoutMs: number,
  fetchedUrls: string[]
): Promise<SafeFetchResponse> {
  let currentUrl = startUrl;

  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects += 1) {
    const validated = await assertSafePublicUrl(currentUrl, lookupFn);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetchFn(validated.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          accept: 'text/turtle, application/ld+json, application/json;q=0.9, */*;q=0.1',
          'user-agent': 'Undefineds-Discovery-Inspector/1.0'
        }
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          throw new Error(`Redirect response ${response.status} missing Location header`);
        }
        if (redirects === MAX_REDIRECTS) {
          throw new Error(`Exceeded maximum redirect limit (${MAX_REDIRECTS})`);
        }
        currentUrl = new URL(location, validated.toString()).toString();
        continue;
      }

      if (!response.ok) {
        throw new Error(`Upstream returned HTTP ${response.status}`);
      }

      const contentType = response.headers.get('content-type') ?? 'text/plain';
      const body = await readBodyLimited(response, MAX_BODY_BYTES);
      const linkHeaders = parseLinkHeaders(response.headers.get('link'), validated.toString());
      fetchedUrls.push(validated.toString());

      return {
        finalUrl: validated.toString(),
        contentType,
        body,
        linkHeaders
      };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new Error('Failed to fetch URL');
}

async function readBodyLimited(response: Response, maxBytes: number): Promise<string> {
  const reader = response.body?.getReader();
  if (!reader) {
    const text = await response.text();
    if (Buffer.byteLength(text, 'utf8') > maxBytes) {
      throw new Error(`Response exceeded max size of ${maxBytes} bytes`);
    }
    return text;
  }

  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      throw new Error(`Response exceeded max size of ${maxBytes} bytes`);
    }
    chunks.push(value);
  }

  return Buffer.concat(chunks.map(chunk => Buffer.from(chunk))).toString('utf8');
}

interface ParsedProfile {
  webId?: string;
  name?: string;
  avatar?: string;
  storage: string[];
  oidcIssuer: string[];
  inbox: string[];
  publicTypeIndex: string[];
  privateTypeIndex: string[];
  registrySet: string[];
  storageDescriptionUrl?: string;
  agentCards: ResolvedAgentCard[];
}

function parseProfileDocument(
  body: string,
  contentType: string,
  baseUrl: string,
  linkHeaders: string[]
): ParsedProfile {
  const storage = new Set<string>();
  const oidcIssuer = new Set<string>();
  const inbox = new Set<string>();
  const publicTypeIndex = new Set<string>();
  const privateTypeIndex = new Set<string>();
  const registrySet = new Set<string>();
  const agentCards: ResolvedAgentCard[] = [];
  let webId: string | undefined;
  let name: string | undefined;
  let avatar: string | undefined;
  let storageDescriptionUrl: string | undefined;

  for (const link of linkHeaders) {
    const [rel, target] = link.split('\t');
    if (!rel || !target) continue;
    if (rel.includes('storageDescription')) {
      storageDescriptionUrl = target;
    } else if (rel.includes('inbox')) {
      inbox.add(target);
    } else if (rel.includes('typeIndex')) {
      publicTypeIndex.add(target);
    }
  }

  const lowerCt = contentType.toLowerCase();
  const trimmed = body.trim();
  const looksJson = lowerCt.includes('json') || trimmed.startsWith('{') || trimmed.startsWith('[');

  if (looksJson) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      const docs = Array.isArray(parsed) ? parsed : [parsed];
      for (const item of docs) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        if (!webId && typeof rec['@id'] === 'string') {
          webId = safeResolveUrl(rec['@id'], baseUrl);
        }
        if (!webId && typeof rec.webId === 'string') {
          webId = safeResolveUrl(rec.webId, baseUrl);
        }
        if (!name) {
          name = firstStringValue(rec, ['name', 'foaf:name', 'vcard:fn', 'schema:name']);
        }
        if (!avatar) {
          avatar = firstUrlValue(rec, ['avatar', 'foaf:img', 'vcard:hasPhoto', 'image'], baseUrl);
        }
        collectUrls(rec, ['pim:storage', 'space:storage', 'storage', 'http://www.w3.org/ns/pim/space#storage'], baseUrl, storage);
        collectUrls(rec, ['solid:oidcIssuer', 'oidcIssuer', 'http://www.w3.org/ns/solid/terms#oidcIssuer'], baseUrl, oidcIssuer);
        collectUrls(rec, ['ldp:inbox', 'inbox', 'http://www.w3.org/ns/ldp#inbox'], baseUrl, inbox);
        collectUrls(rec, ['solid:publicTypeIndex', 'publicTypeIndex', 'http://www.w3.org/ns/solid/terms#publicTypeIndex'], baseUrl, publicTypeIndex);
        collectUrls(rec, ['solid:privateTypeIndex', 'privateTypeIndex', 'http://www.w3.org/ns/solid/terms#privateTypeIndex'], baseUrl, privateTypeIndex);
        collectUrls(rec, ['interop:hasRegistrySet', 'registrySet', 'http://www.w3.org/ns/solid/interop#hasRegistrySet'], baseUrl, registrySet);

        const linkedAgents = rec.agentCards ?? rec['schema:agent'] ?? rec.agents;
        if (Array.isArray(linkedAgents)) {
          for (const agent of linkedAgents) {
            if (typeof agent === 'string') {
              const url = safeResolveUrl(agent, baseUrl);
              if (url) agentCards.push({ url, protocols: [], capabilities: [] });
            } else if (agent && typeof agent === 'object') {
              const a = agent as Record<string, unknown>;
              agentCards.push({
                id: typeof a.id === 'string' ? a.id : (typeof a['@id'] === 'string' ? a['@id'] : undefined),
                name: typeof a.name === 'string' ? a.name : undefined,
                url: typeof a.url === 'string' ? safeResolveUrl(a.url, baseUrl) : undefined,
                delegatedBy: typeof a.delegatedBy === 'string' ? a.delegatedBy : undefined,
                protocols: Array.isArray(a.protocols) ? a.protocols.filter((v): v is string => typeof v === 'string') : [],
                capabilities: Array.isArray(a.capabilities) ? a.capabilities.filter((v): v is string => typeof v === 'string') : []
              });
            }
          }
        }
      }
    } catch {
      // Fall back to Turtle regex extraction below if JSON parse fails
    }
  }

  if (!looksJson || (!webId && storage.size === 0 && oidcIssuer.size === 0 && inbox.size === 0)) {
    const prefixes = parseTurtlePrefixes(body);
    const matchesPredicate = (names: string[], target: Set<string>) => {
      for (const value of extractTurtleObjectIris(body, names, prefixes, baseUrl)) {
        target.add(value);
      }
    };

    matchesPredicate(['pim:storage', 'space:storage', 'http://www.w3.org/ns/pim/space#storage'], storage);
    matchesPredicate(['solid:oidcIssuer', 'http://www.w3.org/ns/solid/terms#oidcIssuer'], oidcIssuer);
    matchesPredicate(['ldp:inbox', 'http://www.w3.org/ns/ldp#inbox'], inbox);
    matchesPredicate(['solid:publicTypeIndex', 'http://www.w3.org/ns/solid/terms#publicTypeIndex'], publicTypeIndex);
    matchesPredicate(['solid:privateTypeIndex', 'http://www.w3.org/ns/solid/terms#privateTypeIndex'], privateTypeIndex);
    matchesPredicate(['interop:hasRegistrySet', 'http://www.w3.org/ns/solid/interop#hasRegistrySet'], registrySet);

    if (!name) {
      name = extractFirstLiteral(body, ['foaf:name', 'vcard:fn', 'schema:name']);
    }
    if (!avatar) {
      const imgs = extractTurtleObjectIris(body, ['foaf:img', 'vcard:hasPhoto', 'http://xmlns.com/foaf/0.1/img'], prefixes, baseUrl);
      avatar = imgs[0];
    }

    const cardIris = extractTurtleObjectIris(
      body,
      ['disc:agentCard', 'schema:agent', 'https://discovery.undefineds.cn/ns#agentCard'],
      prefixes,
      baseUrl
    );
    for (const url of cardIris) {
      agentCards.push({ url, protocols: [], capabilities: [] });
    }

    if (!webId && baseUrl.includes('#')) {
      webId = baseUrl;
    } else if (!webId) {
      const primaryTopic = extractTurtleObjectIris(body, ['foaf:primaryTopic'], prefixes, baseUrl)[0];
      webId = primaryTopic ?? baseUrl;
    }
  }

  return {
    ...(webId ? { webId } : {}),
    ...(name ? { name } : {}),
    ...(avatar ? { avatar } : {}),
    storage: [...storage],
    oidcIssuer: [...oidcIssuer],
    inbox: [...inbox],
    publicTypeIndex: [...publicTypeIndex],
    privateTypeIndex: [...privateTypeIndex],
    registrySet: [...registrySet],
    ...(storageDescriptionUrl ? { storageDescriptionUrl } : {}),
    agentCards
  };
}

function parseLinkHeaders(headerValue: string | null, baseUrl: string): string[] {
  if (!headerValue) {
    return [];
  }
  const results: string[] = [];
  for (const part of headerValue.split(',')) {
    const uriMatch = part.match(/<([^>]+)>/u);
    const relMatch = part.match(/rel\s*=\s*"?([^";]+)"?/iu);
    if (uriMatch?.[1] && relMatch?.[1]) {
      const resolved = safeResolveUrl(uriMatch[1], baseUrl);
      if (resolved) {
        results.push(`${relMatch[1]}\t${resolved}`);
      }
    }
  }
  return results;
}

function parseTurtlePrefixes(body: string): Map<string, string> {
  const map = new Map<string, string>();
  const regex = /(?:@prefix|PREFIX)\s+([a-zA-Z0-9_-]*):\s*<([^>]+)>/giu;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(body)) !== null) {
    const prefix = match[1];
    const iri = match[2];
    if (prefix !== undefined && iri) {
      map.set(prefix, iri);
    }
  }
  return map;
}

function extractTurtleObjectIris(
  body: string,
  predicates: string[],
  prefixes: Map<string, string>,
  baseUrl: string
): string[] {
  const found: string[] = [];
  for (const predicate of predicates) {
    const escaped = predicate.startsWith('http')
      ? `<${escapeRegex(predicate)}>`
      : escapeRegex(predicate);
    const pattern = new RegExp(`(?:\\s|^|;)${escaped}\\s+((?:<[^>]+>|[a-zA-Z0-9_-]*:[a-zA-Z0-9_./#-]+)(?:\\s*,\\s*(?:<[^>]+>|[a-zA-Z0-9_-]*:[a-zA-Z0-9_./#-]+))*)`, 'giu');
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(body)) !== null) {
      const objectList = match[1] ?? '';
      for (const token of objectList.split(',')) {
        const clean = token.trim();
        if (clean.startsWith('<') && clean.endsWith('>')) {
          const resolved = safeResolveUrl(clean.slice(1, -1), baseUrl);
          if (resolved) found.push(resolved);
        } else {
          const colonIdx = clean.indexOf(':');
          if (colonIdx > 0) {
            const pfx = clean.slice(0, colonIdx);
            const suffix = clean.slice(colonIdx + 1);
            const base = prefixes.get(pfx);
            if (base) {
              const resolved = safeResolveUrl(`${base}${suffix}`, baseUrl);
              if (resolved) found.push(resolved);
            }
          }
        }
      }
    }
  }
  return found;
}

function extractFirstLiteral(body: string, predicates: string[]): string | undefined {
  for (const predicate of predicates) {
    const pattern = new RegExp(`(?:${escapeRegex(predicate)}|"${escapeRegex(predicate)}")\\s*[:\\s]\\s*"((?:[^"\\\\]|\\\\.)*)"`, 'iu');
    const match = body.match(pattern);
    if (match?.[1]) {
      return match[1].replace(/\\"/gu, '"').replace(/\\\\/gu, '\\').trim();
    }
  }
  return undefined;
}

function collectUrls(
  rec: Record<string, unknown>,
  keys: string[],
  baseUrl: string,
  target: Set<string>
): void {
  for (const key of keys) {
    const value = rec[key];
    if (!value) continue;
    const list = Array.isArray(value) ? value : [value];
    for (const item of list) {
      if (typeof item === 'string') {
        const resolved = safeResolveUrl(item, baseUrl);
        if (resolved) target.add(resolved);
      } else if (item && typeof item === 'object' && typeof (item as Record<string, unknown>)['@id'] === 'string') {
        const resolved = safeResolveUrl((item as Record<string, unknown>)['@id'] as string, baseUrl);
        if (resolved) target.add(resolved);
      }
    }
  }
}

function firstStringValue(rec: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = rec[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (Array.isArray(value)) {
      const first = value.find(v => typeof v === 'string' && v.trim());
      if (typeof first === 'string') return first.trim();
    }
  }
  return undefined;
}

function firstUrlValue(rec: Record<string, unknown>, keys: string[], baseUrl: string): string | undefined {
  const set = new Set<string>();
  collectUrls(rec, keys, baseUrl, set);
  return [...set][0];
}

function safeResolveUrl(raw: string, baseUrl: string): string | undefined {
  try {
    const resolved = new URL(raw.trim(), baseUrl);
    if (resolved.protocol === 'https:' || resolved.protocol === 'http:') {
      return resolved.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function ensureTrailingSlash(url: string): string {
  return url.endsWith('/') ? url : `${url}/`;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}
