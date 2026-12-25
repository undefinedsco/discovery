import { readFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { extname, join, normalize, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  negotiateFormat,
  serializeEntryTurtle,
  serializeListTurtle,
  toJsonLdEntry,
  toJsonLdList
} from '../catalog/rdf.js';
import {
  ResolveInputError,
  resolveSolidProfile,
  SsrfBlockedError,
  type ResolveOptions
} from '../catalog/resolver.js';
import { CatalogService } from '../catalog/service.js';
import { CATALOG_KINDS, type CatalogKind, type CatalogQuery } from '../catalog/types.js';
import { CatalogValidationError } from '../catalog/validation.js';
import type { ModelOverride, ModelQuery, ProviderOverride, RegistryData } from '../types.js';
import { RegistryService } from '../core/registry-service.js';
import { checksumJson } from '../core/utils.js';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const DEFAULT_PUBLIC_DIR = resolve(__dirname, '..', 'public');

const STATIC_MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.ico': 'image/x-icon'
};

export interface ApiServer {
  server: Server;
  listen(port?: number, host?: string): Promise<number>;
  close(): Promise<void>;
}

export interface ApiServerOptions {
  catalog?: CatalogService;
  resolveOptions?: ResolveOptions;
  publicDir?: string;
}

export interface ApiResult {
  statusCode: number;
  body: unknown;
  rawBody?: string | Buffer;
  contentType?: string;
  headers?: Record<string, string>;
}

export interface ApiRequestOptions {
  headers?: Record<string, string | string[] | undefined>;
  body?: unknown;
  adminApiKey?: string;
  catalog?: CatalogService;
  resolveOptions?: ResolveOptions;
  publicDir?: string;
}

class HttpError extends Error {
  constructor(readonly statusCode: number, message: string) {
    super(message);
  }
}

export function createApiServer(
  registry: RegistryService,
  adminApiKey?: string,
  serverOptions: ApiServerOptions = {}
): ApiServer {
  const server = createServer((request, response) => {
    void handleNodeRequest(registry, adminApiKey, serverOptions, request, response);
  });

  return {
    server,
    listen(port = 3000, host = '0.0.0.0') {
      return new Promise((resolvePromise, reject) => {
        server.once('error', reject);
        server.listen(port, host, () => {
          server.off('error', reject);
          const address = server.address();
          resolvePromise(typeof address === 'object' && address ? address.port : port);
        });
      });
    },
    close() {
      return new Promise((resolvePromise, reject) => {
        server.close(error => {
          if (error) {
            reject(error);
            return;
          }
          resolvePromise();
        });
      });
    }
  };
}

export async function handleApiRequest(
  registry: RegistryService,
  method: string,
  rawUrl: string,
  options: ApiRequestOptions = {}
): Promise<ApiResult> {
  const isHead = method === 'HEAD';
  const routeMethod = isHead ? 'GET' : method;
  const url = new URL(rawUrl, 'http://localhost');
  const path = url.pathname.replace(/\/$/u, '') || '/';
  const segments = path.split('/').filter(Boolean).map(decodeURIComponent);

  if (routeMethod === 'GET' && path === '/health') {
    return { statusCode: 200, body: isHead ? undefined : { status: 'ok' } };
  }

  // Unified Solid & AI Ecosystem Discovery API (v1)
  if (segments[0] === 'api' && segments[1] === 'v1') {
    if (routeMethod === 'POST' && segments[2] === 'resolve' && segments.length === 3) {
      assertJsonBody(options.body);
      const targetUrl = (options.body as Record<string, unknown>).url;
      if (typeof targetUrl !== 'string' || !targetUrl.trim()) {
        throw new HttpError(400, 'Expected a non-empty "url" string field');
      }
      try {
        const result = await resolveSolidProfile(targetUrl, options.resolveOptions);
        return { statusCode: 200, body: result };
      } catch (error) {
        if (error instanceof ResolveInputError) {
          throw new HttpError(400, error.message);
        }
        if (error instanceof SsrfBlockedError) {
          throw new HttpError(403, error.message);
        }
        throw new HttpError(502, error instanceof Error ? error.message : 'Failed to resolve profile');
      }
    }

    if (segments[2] === 'catalog') {
      const catalog = options.catalog;
      if (!catalog) {
        throw new HttpError(503, 'Discovery catalog service is not configured');
      }

      if (routeMethod === 'GET' && segments.length === 4 && segments[3] === 'stats') {
        const stats = await catalog.getStats();
        return buildCachedResult(stats, stats.generatedAt, options.headers, isHead);
      }

      if (routeMethod === 'GET' && segments.length === 3) {
        const query = parseCatalogQuery(url);
        const list = await catalog.listEntries(query);
        const format = negotiateFormat(headerValue(options.headers?.accept));
        return buildNegotiatedCatalogListResult(list, format, options.headers, isHead);
      }

      if (routeMethod === 'GET' && segments.length === 4) {
        const detail = await catalog.getEntryDetail(segments[3] ?? '');
        if (!detail) {
          return { statusCode: 404, body: { error: 'Catalog entry not found' } };
        }
        const format = negotiateFormat(headerValue(options.headers?.accept));
        return buildNegotiatedCatalogEntryResult(detail, format, options.headers, isHead);
      }

      if (routeMethod === 'POST' && segments.length === 3) {
        assertAdminAuthorized(options.headers, options.adminApiKey);
        assertJsonBody(options.body);
        try {
          const saved = await catalog.upsertEntry(options.body);
          return { statusCode: 201, body: saved };
        } catch (error) {
          if (error instanceof CatalogValidationError) {
            throw new HttpError(400, error.message);
          }
          throw error;
        }
      }

      if (routeMethod === 'DELETE' && segments.length === 4) {
        assertAdminAuthorized(options.headers, options.adminApiKey);
        const outcome = await catalog.deleteEntry(segments[3] ?? '');
        if (!outcome.deleted) {
          if (outcome.isBuiltIn) {
            return {
              statusCode: 409,
              body: { error: 'Built-in catalog entries cannot be deleted; override them with POST instead.' }
            };
          }
          return { statusCode: 404, body: { error: 'Catalog entry not found' } };
        }
        return { statusCode: 200, body: { status: 'deleted', id: segments[3] } };
      }
    }
  }

  // Existing LLM Model Registry API (preserved intact)
  if (routeMethod === 'GET' && path === '/registry') {
    const current = await registry.getRegistry();
    return buildCachedResult(current, current, options.headers, isHead);
  }

  if (routeMethod === 'GET' && path === '/registry/version') {
    const current = await registry.getRegistry();
    return buildCachedResult({
      version: current.version,
      generatedAt: current.generatedAt
    }, current, options.headers, isHead);
  }

  if (routeMethod === 'GET' && path === '/sources') {
    const current = await registry.getRegistry();
    return buildCachedResult(current.sources, current, options.headers, isHead);
  }

  if (routeMethod === 'GET' && path === '/stats') {
    const current = await registry.getRegistry();
    return buildCachedResult({
      version: current.version,
      generatedAt: current.generatedAt,
      providerCount: current.providers.length,
      modelCount: current.models.length,
      sourceCount: current.sources.length
    }, current, options.headers, isHead);
  }

  if (routeMethod === 'POST' && path === '/admin/sync/openrouter') {
    assertAdminAuthorized(options.headers, options.adminApiKey);
    const synced = await registry.syncOpenRouter();
    return {
      statusCode: 200,
      body: {
        status: 'ok',
        generatedAt: synced.generatedAt,
        providers: synced.providers.length,
        models: synced.models.length
      }
    };
  }

  if (routeMethod === 'GET' && path === '/admin/overrides/providers') {
    assertAdminAuthorized(options.headers, options.adminApiKey);
    return { statusCode: 200, body: await registry.listProviderOverrides() };
  }

  if (routeMethod === 'GET' && path === '/admin/overrides/models') {
    assertAdminAuthorized(options.headers, options.adminApiKey);
    return { statusCode: 200, body: await registry.listModelOverrides() };
  }

  if (routeMethod === 'PUT' && segments[0] === 'admin' && segments[1] === 'overrides' && segments[2] === 'providers' && segments.length === 4) {
    assertAdminAuthorized(options.headers, options.adminApiKey);
    assertJsonBody(options.body);
    const refreshed = await registry.upsertProviderOverride(segments[3] ?? '', options.body as ProviderOverride);
    return {
      statusCode: 200,
      body: { status: 'ok', refreshedAt: refreshed?.generatedAt ?? null }
    };
  }

  if (routeMethod === 'DELETE' && segments[0] === 'admin' && segments[1] === 'overrides' && segments[2] === 'providers' && segments.length === 4) {
    assertAdminAuthorized(options.headers, options.adminApiKey);
    const refreshed = await registry.deleteProviderOverride(segments[3] ?? '');
    return {
      statusCode: 200,
      body: { status: 'ok', refreshedAt: refreshed?.generatedAt ?? null }
    };
  }

  if (routeMethod === 'PUT' && segments[0] === 'admin' && segments[1] === 'overrides' && segments[2] === 'models' && segments.length === 5) {
    assertAdminAuthorized(options.headers, options.adminApiKey);
    assertJsonBody(options.body);
    const refreshed = await registry.upsertModelOverride(segments[3] ?? '', segments[4] ?? '', options.body as ModelOverride);
    return {
      statusCode: 200,
      body: { status: 'ok', refreshedAt: refreshed?.generatedAt ?? null }
    };
  }

  if (routeMethod === 'DELETE' && segments[0] === 'admin' && segments[1] === 'overrides' && segments[2] === 'models' && segments.length === 5) {
    assertAdminAuthorized(options.headers, options.adminApiKey);
    const refreshed = await registry.deleteModelOverride(segments[3] ?? '', segments[4] ?? '');
    return {
      statusCode: 200,
      body: { status: 'ok', refreshedAt: refreshed?.generatedAt ?? null }
    };
  }

  if (routeMethod === 'GET' && path === '/providers') {
    const current = await registry.getRegistry();
    return buildCachedResult(current.providers, current, options.headers, isHead);
  }

  if (routeMethod === 'GET' && segments[0] === 'providers' && segments.length === 2) {
    const current = await registry.getRegistry();
    const provider = current.providers.find(item => item.id === (segments[1] ?? '')) ?? null;
    return provider
      ? buildCachedResult(provider, current, options.headers, isHead)
      : { statusCode: 404, body: { error: 'Provider not found' } };
  }

  if (routeMethod === 'GET' && segments[0] === 'providers' && segments[2] === 'version' && segments.length === 3) {
    const current = await registry.getRegistry();
    const provider = current.providers.find(item => item.id === (segments[1] ?? '')) ?? null;
    return provider
      ? buildCachedResult({
          providerId: provider.id,
          updatedAt: provider.updatedAt
        }, current, options.headers, isHead)
      : { statusCode: 404, body: { error: 'Provider not found' } };
  }

  if (routeMethod === 'GET' && segments[0] === 'providers' && segments[2] === 'models' && segments.length === 3) {
    const current = await registry.getRegistry();
    const providerId = segments[1] ?? '';
    return buildCachedResult(current.models.filter(model => model.providerId === providerId), current, options.headers, isHead);
  }

  if (routeMethod === 'GET' && segments[0] === 'providers' && segments[2] === 'models' && segments.length === 4) {
    const current = await registry.getRegistry();
    const model = current.models.find(item => item.providerId === (segments[1] ?? '') && item.modelId === (segments[3] ?? '')) ?? null;
    return model
      ? buildCachedResult(model, current, options.headers, isHead)
      : { statusCode: 404, body: { error: 'Model not found' } };
  }

  if (routeMethod === 'GET' && segments[0] === 'providers' && segments[2] === 'models' && segments[4] === 'version' && segments.length === 5) {
    const current = await registry.getRegistry();
    const model = current.models.find(item => item.providerId === (segments[1] ?? '') && item.modelId === (segments[3] ?? '')) ?? null;
    return model
      ? buildCachedResult({
          providerId: model.providerId,
          modelId: model.modelId,
          updatedAt: model.updatedAt
        }, current, options.headers, isHead)
      : { statusCode: 404, body: { error: 'Model not found' } };
  }

  if (routeMethod === 'GET' && segments[0] === 'providers' && segments[2] === 'models' && segments[4] === 'sources' && segments.length === 5) {
    const current = await registry.getRegistry();
    const model = current.models.find(item => item.providerId === (segments[1] ?? '') && item.modelId === (segments[3] ?? ''));
    const sources = model
      ? current.sources.filter(source => model.sourceIds.includes(source.id))
      : [];
    return buildCachedResult(sources, current, options.headers, isHead);
  }

  if (routeMethod === 'GET' && path === '/models') {
    const current = await registry.getRegistry();
    const query = parseModelQuery(url);
    return buildCachedResult(current.models.filter(model => matchesQuery(model, query)), current, options.headers, isHead);
  }

  // Static Frontend UI (self-contained build in dist/public/)
  if (routeMethod === 'GET') {
    const staticResult = await tryServeStaticAsset(path, options.publicDir ?? DEFAULT_PUBLIC_DIR, isHead);
    if (staticResult) {
      return staticResult;
    }
  }

  return { statusCode: 404, body: { error: 'Not found' } };
}

async function tryServeStaticAsset(
  path: string,
  publicDir: string,
  isHead: boolean
): Promise<ApiResult | null> {
  const isSpaRoute =
    path === '/' ||
    path === '/inspector' ||
    path === '/models-ui' ||
    path.startsWith('/catalog/');

  const relativePath = isSpaRoute ? 'index.html' : path.replace(/^\/+/u, '');
  const normalized = normalize(relativePath);
  if (normalized.startsWith('..') || normalized.includes('/..')) {
    return null;
  }

  const filePath = resolve(join(publicDir, normalized));
  if (!filePath.startsWith(resolve(publicDir))) {
    return null;
  }

  try {
    const content = await readFile(filePath);
    const ext = extname(filePath).toLowerCase();
    const contentType = STATIC_MIME_TYPES[ext] ?? 'application/octet-stream';
    const isHtml = ext === '.html';
    return {
      statusCode: 200,
      body: isHead ? undefined : null,
      rawBody: isHead ? undefined : content,
      contentType,
      headers: {
        'cache-control': isHtml ? 'no-cache' : 'public, max-age=300',
        'x-content-type-options': 'nosniff'
      }
    };
  } catch {
    return null;
  }
}

async function handleNodeRequest(
  registry: RegistryService,
  adminApiKey: string | undefined,
  serverOptions: ApiServerOptions,
  request: IncomingMessage,
  response: ServerResponse
): Promise<void> {
  try {
    const body = await readJsonBody(request);
    const result = await handleApiRequest(registry, request.method ?? 'GET', request.url ?? '/', {
      headers: request.headers,
      body,
      adminApiKey,
      catalog: serverOptions.catalog,
      resolveOptions: serverOptions.resolveOptions,
      publicDir: serverOptions.publicDir
    });
    sendResponse(response, result);
  } catch (error) {
    if (error instanceof HttpError) {
      sendResponse(response, {
        statusCode: error.statusCode,
        body: { error: error.message }
      });
      return;
    }

    if (error instanceof SyntaxError) {
      sendResponse(response, {
        statusCode: 400,
        body: { error: 'Invalid JSON request body' }
      });
      return;
    }

    sendResponse(response, {
      statusCode: 500,
      body: { error: error instanceof Error ? error.message : 'Unexpected server error' }
    });
  }
}

async function readJsonBody(request: IncomingMessage): Promise<unknown> {
  if (request.method === 'GET' || request.method === 'DELETE' || request.method === 'HEAD') {
    return undefined;
  }

  const maxBytes = 256 * 1024;
  const chunks: Buffer[] = [];
  let total = 0;
  for await (const chunk of request) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    total += buf.byteLength;
    if (total > maxBytes) {
      throw new HttpError(413, 'Request body too large');
    }
    chunks.push(buf);
  }

  if (chunks.length === 0) {
    return undefined;
  }

  const raw = Buffer.concat(chunks).toString('utf8').trim();
  if (!raw) {
    return undefined;
  }

  return JSON.parse(raw);
}

function buildNegotiatedCatalogListResult(
  list: import('../catalog/types.js').CatalogListResponse,
  format: 'json' | 'jsonld' | 'turtle',
  requestHeaders?: ApiRequestOptions['headers'],
  omitBody = false
): ApiResult {
  if (format === 'turtle') {
    const turtle = serializeListTurtle(list);
    return buildCachedRawResult(turtle, 'text/turtle; charset=utf-8', list.generatedAt, requestHeaders, omitBody);
  }
  if (format === 'jsonld') {
    const jsonld = toJsonLdList(list);
    return buildCachedRawResult(JSON.stringify(jsonld, null, 2), 'application/ld+json; charset=utf-8', list.generatedAt, requestHeaders, omitBody);
  }
  return buildCachedResult(list, list.generatedAt, requestHeaders, omitBody);
}

function buildNegotiatedCatalogEntryResult(
  detail: import('../catalog/types.js').CatalogEntryDetail,
  format: 'json' | 'jsonld' | 'turtle',
  requestHeaders?: ApiRequestOptions['headers'],
  omitBody = false
): ApiResult {
  if (format === 'turtle') {
    const turtle = serializeEntryTurtle(detail);
    return buildCachedRawResult(turtle, 'text/turtle; charset=utf-8', detail.updatedAt, requestHeaders, omitBody);
  }
  if (format === 'jsonld') {
    const jsonld = toJsonLdEntry(detail);
    return buildCachedRawResult(JSON.stringify(jsonld, null, 2), 'application/ld+json; charset=utf-8', detail.updatedAt, requestHeaders, omitBody);
  }
  return buildCachedResult(detail, detail.updatedAt, requestHeaders, omitBody);
}

function buildCachedRawResult(
  payload: string,
  contentType: string,
  generatedAt: string,
  requestHeaders?: ApiRequestOptions['headers'],
  omitBody = false
): ApiResult {
  const etag = buildEtag({ contentType, payload }, generatedAt);
  const lastModified = new Date(generatedAt).toUTCString();
  const headers = {
    'cache-control': 'public, max-age=60, stale-while-revalidate=300',
    etag,
    'last-modified': lastModified,
    vary: 'Accept, Accept-Encoding'
  };

  if (isNotModified(requestHeaders, etag, generatedAt)) {
    return { statusCode: 304, body: undefined, headers };
  }

  return {
    statusCode: 200,
    body: omitBody ? undefined : null,
    rawBody: omitBody ? undefined : payload,
    contentType,
    headers
  };
}

function buildCachedResult(
  body: unknown,
  registryOrTimestamp: RegistryData | string,
  requestHeaders?: ApiRequestOptions['headers'],
  omitBody = false
): ApiResult {
  const generatedAt = typeof registryOrTimestamp === 'string'
    ? registryOrTimestamp
    : registryOrTimestamp.generatedAt;
  const etag = buildEtag(body, generatedAt);
  const lastModified = new Date(generatedAt).toUTCString();
  const headers = {
    'cache-control': 'public, max-age=60, stale-while-revalidate=300',
    etag,
    'last-modified': lastModified,
    vary: 'Accept, Accept-Encoding'
  };

  if (isNotModified(requestHeaders, etag, generatedAt)) {
    return {
      statusCode: 304,
      body: undefined,
      headers
    };
  }

  return {
    statusCode: 200,
    body: omitBody ? undefined : body,
    headers
  };
}

function buildEtag(body: unknown, generatedAt: string): string {
  return `W/\"${generatedAt}:${checksumJson(body).slice(0, 16)}\"`;
}

function isNotModified(
  headers: ApiRequestOptions['headers'],
  etag: string,
  generatedAt: string
): boolean {
  const ifNoneMatch = headerValue(headers?.['if-none-match']);
  if (ifNoneMatch && ifNoneMatch === etag) {
    return true;
  }

  const ifModifiedSince = headerValue(headers?.['if-modified-since']);
  if (!ifModifiedSince) {
    return false;
  }

  const modifiedSince = Date.parse(ifModifiedSince);
  const updatedAt = Date.parse(generatedAt);

  return Number.isFinite(modifiedSince) && Number.isFinite(updatedAt) && modifiedSince >= updatedAt;
}

function assertAdminAuthorized(headers: ApiRequestOptions['headers'], adminApiKey?: string): void {
  if (!adminApiKey) {
    throw new HttpError(503, 'Admin API is disabled: ADMIN_API_KEY is not configured');
  }

  const xAdminKey = headerValue(headers?.['x-admin-key']);
  const authHeader = headerValue(headers?.authorization);
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : undefined;
  const provided = xAdminKey ?? bearer;

  if (!provided || provided !== adminApiKey) {
    throw new HttpError(401, 'Admin authorization failed');
  }
}

function headerValue(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }
  return value;
}

function assertJsonBody(body: unknown): void {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw new HttpError(400, 'Expected a JSON object body');
  }
}

function parseCatalogQuery(url: URL): CatalogQuery {
  const query: CatalogQuery = {};
  const kind = url.searchParams.get('kind');
  const q = url.searchParams.get('q');
  const tag = url.searchParams.get('tag');
  const harness = url.searchParams.get('harness');
  const shapeTree = url.searchParams.get('shapeTree');
  const protocol = url.searchParams.get('protocol');
  const verifiedOnly = url.searchParams.get('verifiedOnly');
  const limitRaw = url.searchParams.get('limit');
  const offsetRaw = url.searchParams.get('offset');

  if (kind && CATALOG_KINDS.includes(kind as CatalogKind)) {
    query.kind = kind as CatalogKind;
  } else if (kind) {
    throw new HttpError(400, `Invalid kind filter "${kind}". Expected one of: ${CATALOG_KINDS.join(', ')}`);
  }
  if (q) query.q = q;
  if (tag) query.tag = tag;
  if (harness) query.harness = harness;
  if (shapeTree) query.shapeTree = shapeTree;
  if (protocol) query.protocol = protocol;
  if (verifiedOnly === 'true' || verifiedOnly === '1') query.verifiedOnly = true;

  if (limitRaw !== null) {
    const parsed = Number.parseInt(limitRaw, 10);
    if (Number.isFinite(parsed) && parsed > 0) query.limit = parsed;
  }
  if (offsetRaw !== null) {
    const parsed = Number.parseInt(offsetRaw, 10);
    if (Number.isFinite(parsed) && parsed >= 0) query.offset = parsed;
  }

  return query;
}

function parseModelQuery(url: URL): ModelQuery {
  const query: ModelQuery = {};

  const provider = url.searchParams.get('provider');
  const capability = url.searchParams.get('capability');
  const inputModality = url.searchParams.get('inputModality');
  const outputModality = url.searchParams.get('outputModality');
  const status = url.searchParams.get('status');
  const releaseStage = url.searchParams.get('releaseStage');
  const q = url.searchParams.get('q');

  if (provider) query.provider = provider;
  if (capability) query.capability = capability;
  if (inputModality) query.inputModality = inputModality;
  if (outputModality) query.outputModality = outputModality;
  if (status) query.status = status as ModelQuery['status'];
  if (releaseStage) query.releaseStage = releaseStage as ModelQuery['releaseStage'];
  if (q) query.q = q;

  return query;
}

function matchesQuery(model: import('../types.js').ModelRecord, query: ModelQuery): boolean {
  if (query.provider && model.providerId !== query.provider) {
    return false;
  }

  if (query.capability && !model.capabilities.includes(query.capability)) {
    return false;
  }

  if (query.inputModality && !model.inputModalities.includes(query.inputModality)) {
    return false;
  }

  if (query.outputModality && !model.outputModalities.includes(query.outputModality)) {
    return false;
  }

  if (query.status && model.status !== query.status) {
    return false;
  }

  if (query.releaseStage && model.releaseStage !== query.releaseStage) {
    return false;
  }

  if (query.q) {
    const needle = query.q.toLowerCase();
    const haystacks = [
      `${model.providerId}/${model.modelId}`,
      model.providerId,
      model.modelId,
      model.name,
      model.family,
      ...model.aliases
    ];
    if (!haystacks.some(value => value.toLowerCase().includes(needle))) {
      return false;
    }
  }

  return true;
}

function sendResponse(response: ServerResponse, result: ApiResult): void {
  const { statusCode, body, rawBody, contentType, headers = {} } = result;
  if (statusCode === 304 || (body === undefined && rawBody === undefined)) {
    response.writeHead(statusCode, headers);
    response.end();
    return;
  }

  if (rawBody !== undefined) {
    const buf = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(rawBody, 'utf8');
    response.writeHead(statusCode, {
      'content-type': contentType ?? 'application/octet-stream',
      'content-length': buf.byteLength.toString(),
      ...headers
    });
    response.end(buf);
    return;
  }

  const payload = JSON.stringify(body, null, 2);
  response.writeHead(statusCode, {
    'content-type': contentType ?? 'application/json; charset=utf-8',
    'content-length': Buffer.byteLength(payload).toString(),
    ...headers
  });
  response.end(payload);
}
