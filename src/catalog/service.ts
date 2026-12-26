import { buildInstallSnippets, DISCOVERY_BASE_IRI } from './rdf.js';
import { buildSeedCatalog } from './seed.js';
import {
  CATALOG_KINDS,
  type CatalogEntry,
  type CatalogEntryDetail,
  type CatalogKind,
  type CatalogListResponse,
  type CatalogQuery,
  type CatalogStatsResponse,
  type CatalogStore
} from './types.js';
import { validateCatalogEntryInput } from './validation.js';

export class CatalogService {
  private readonly builtInMap = new Map<string, CatalogEntry>();

  constructor(private readonly store: CatalogStore) {
    for (const entry of buildSeedCatalog()) {
      this.builtInMap.set(entry.id, entry);
    }
  }

  async initialize(): Promise<void> {
    await this.store.migrateCatalog();
  }

  async listEntries(query: CatalogQuery = {}): Promise<CatalogListResponse> {
    const all = await this.getMergedEntries();
    const filtered = all.filter(entry => matchesCatalogQuery(entry, query));
    const limit = Math.min(Math.max(query.limit ?? 100, 1), 200);
    const offset = Math.max(query.offset ?? 0, 0);
    const generatedAt = all.reduce(
      (latest, item) => (item.updatedAt > latest ? item.updatedAt : latest),
      '1970-01-01T00:00:00.000Z'
    );

    return {
      version: 1,
      generatedAt,
      total: filtered.length,
      limit,
      offset,
      items: filtered.slice(offset, offset + limit)
    };
  }

  async getStats(): Promise<CatalogStatsResponse> {
    const all = await this.getMergedEntries();
    const countsByKind = Object.fromEntries(
      CATALOG_KINDS.map(kind => [kind, 0])
    ) as Record<CatalogKind, number>;

    let verifiedCount = 0;
    let builtInCount = 0;
    let generatedAt = '1970-01-01T00:00:00.000Z';

    for (const entry of all) {
      countsByKind[entry.kind] = (countsByKind[entry.kind] ?? 0) + 1;
      if (entry.verified) verifiedCount += 1;
      if (entry.builtIn) builtInCount += 1;
      if (entry.updatedAt > generatedAt) generatedAt = entry.updatedAt;
    }

    return {
      version: 1,
      generatedAt,
      total: all.length,
      verifiedCount,
      builtInCount,
      countsByKind
    };
  }

  async getEntryDetail(id: string, baseUrl = DISCOVERY_BASE_IRI): Promise<CatalogEntryDetail | null> {
    const stored = await this.store.getCatalogEntry(id);
    const entry = stored ?? this.builtInMap.get(id) ?? null;
    if (!entry) {
      return null;
    }
    return {
      ...entry,
      installSnippets: buildInstallSnippets(entry, baseUrl)
    };
  }

  async upsertEntry(rawInput: unknown): Promise<CatalogEntryDetail> {
    const idHint = rawInput && typeof rawInput === 'object' && typeof (rawInput as Record<string, unknown>).id === 'string'
      ? ((rawInput as Record<string, unknown>).id as string).trim().toLowerCase()
      : undefined;
    const existing = idHint ? await this.store.getCatalogEntry(idHint) : null;
    const entry = validateCatalogEntryInput(rawInput, existing?.createdAt);
    await this.store.upsertCatalogEntry(entry);
    return {
      ...entry,
      installSnippets: buildInstallSnippets(entry)
    };
  }

  async deleteEntry(id: string): Promise<{ deleted: boolean; isBuiltIn: boolean }> {
    const deleted = await this.store.deleteCatalogEntry(id);
    return {
      deleted,
      isBuiltIn: this.builtInMap.has(id)
    };
  }

  private async getMergedEntries(): Promise<CatalogEntry[]> {
    const stored = await this.store.listCatalogEntries();
    const merged = new Map<string, CatalogEntry>(this.builtInMap);
    for (const entry of stored) {
      merged.set(entry.id, entry);
    }

    const kindRank = new Map<CatalogKind, number>(CATALOG_KINDS.map((kind, index) => [kind, index]));

    return [...merged.values()].sort((a, b) => {
      const rankDiff = (kindRank.get(a.kind) ?? 99) - (kindRank.get(b.kind) ?? 99);
      if (rankDiff !== 0) return rankDiff;
      if (a.verified !== b.verified) return a.verified ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
  }
}

function matchesCatalogQuery(entry: CatalogEntry, query: CatalogQuery): boolean {
  if (query.kind && entry.kind !== query.kind) {
    return false;
  }
  if (query.verifiedOnly && !entry.verified) {
    return false;
  }
  if (query.tag) {
    const tagLower = query.tag.toLowerCase();
    if (!entry.tags.some(tag => tag.toLowerCase() === tagLower)) {
      return false;
    }
  }
  if (query.harness) {
    const harnessLower = query.harness.toLowerCase();
    const spec = entry.spec as unknown as Record<string, unknown>;
    const specHarnesses = Array.isArray(spec.compatibleHarnesses)
      ? spec.compatibleHarnesses.filter((v): v is string => typeof v === 'string')
      : [];
    const combined = [...(entry.harnesses ?? []), ...specHarnesses];
    if (!combined.some(item => item.toLowerCase() === harnessLower)) {
      return false;
    }
  }
  if (query.protocol) {
    const protocolLower = query.protocol.toLowerCase();
    const spec = entry.spec as unknown as Record<string, unknown>;
    const specProtocols = Array.isArray(spec.protocols)
      ? spec.protocols.filter((v): v is string => typeof v === 'string')
      : [];
    const combined = [...(entry.protocols ?? []), ...specProtocols];
    if (!combined.some(item => item.toLowerCase() === protocolLower)) {
      return false;
    }
  }
  if (query.shapeTree) {
    const targetLower = query.shapeTree.toLowerCase();
    const spec = entry.spec as unknown as Record<string, unknown>;
    const candidates = [
      entry.shapeTreeUri,
      typeof spec.shapeTreeUri === 'string' ? spec.shapeTreeUri : undefined,
      typeof spec.targetShapeTreeUri === 'string' ? spec.targetShapeTreeUri : undefined,
      ...(entry.accessNeeds?.map(need => need.shapeTreeUri) ?? [])
    ].filter((v): v is string => Boolean(v));
    if (!candidates.some(uri => uri.toLowerCase().includes(targetLower))) {
      return false;
    }
  }
  if (query.q) {
    const needle = query.q.toLowerCase();
    const haystacks = [
      entry.id,
      entry.name,
      entry.summary,
      entry.description ?? '',
      entry.kind,
      entry.provenance.publisherWebId,
      entry.shapeTreeUri ?? '',
      ...entry.tags,
      ...(entry.protocols ?? []),
      ...(entry.harnesses ?? [])
    ];
    if (!haystacks.some(value => value.toLowerCase().includes(needle))) {
      return false;
    }
  }

  return true;
}
