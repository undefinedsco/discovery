import { DISCOVERY_BASE_IRI } from './rdf.js';
import {
  CATALOG_KINDS,
  type AccessMode,
  type AccessNeed,
  type CatalogEntry,
  type CatalogKind,
  type CatalogLinks,
  type CatalogProvenance,
  type LensHint,
  type TrustTier
} from './types.js';

const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{1,80}$/u;
const SHA256_PATTERN = /^[a-f0-9]{64}$/iu;
const SEMVER_LIKE_PATTERN = /^[0-9]+\.[0-9]+\.[0-9]+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/u;
const ACCESS_MODES = new Set<AccessMode>(['Read', 'Write', 'Append', 'Create', 'Update', 'Delete']);
const TRUST_TIERS = new Set<TrustTier>(['official', 'verified', 'community']);
const FORBIDDEN_AGENT_KEYS = new Set([
  'rawWorkers',
  'workers',
  'privateMemory',
  'memoryDump',
  'systemPrompt',
  'apiKey',
  'credentials',
  'accessToken',
  'secret'
]);

export class CatalogValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CatalogValidationError';
  }
}

export function validateCatalogEntryInput(raw: unknown, existingCreatedAt?: string): CatalogEntry {
  const input = requireRecord(raw, 'Catalog entry');

  if (input.kind === 'worker') {
    throw new CatalogValidationError('Worker entries are strictly forbidden in public discovery catalog');
  }

  const kind = requireCatalogKind(input.kind);
  const id = requireString(input.id, 'id').trim().toLowerCase();
  if (!ID_PATTERN.test(id)) {
    throw new CatalogValidationError('id must match /^[a-z0-9][a-z0-9._-]{1,80}$/');
  }

  const name = requireString(input.name, 'name').trim();
  const summary = requireString(input.summary, 'summary').trim();
  const description = optionalString(input.description);
  const tags = normalizeStringList(input.tags, 'tags');
  const protocols = optionalStringList(input.protocols, 'protocols');
  const harnesses = optionalStringList(input.harnesses, 'harnesses');
  const shapeTreeUri = optionalHttpUrl(input.shapeTreeUri, 'shapeTreeUri', true);

  const provenance = validateProvenance(input.provenance, kind);
  const spec = validateSpec(kind, input.spec, provenance);
  const accessNeeds = input.accessNeeds === undefined ? undefined : validateAccessNeeds(input.accessNeeds);
  const lens = input.lens === undefined ? undefined : validateLens(input.lens);
  const links = input.links === undefined ? undefined : validateLinks(input.links);

  const trustTier = input.trustTier === undefined
    ? 'community'
    : requireTrustTier(input.trustTier);
  const verified = typeof input.verified === 'boolean' ? input.verified : trustTier !== 'community';
  const now = new Date().toISOString();

  const iri = optionalHttpUrl(input.iri, 'iri', true) ?? `${DISCOVERY_BASE_IRI}/catalog/${encodeURIComponent(id)}`;

  return {
    id,
    iri,
    kind,
    name,
    summary,
    ...(description ? { description } : {}),
    tags,
    verified,
    builtIn: false,
    trustTier,
    provenance,
    ...(accessNeeds ? { accessNeeds } : {}),
    ...(lens ? { lens } : {}),
    ...(protocols ? { protocols } : {}),
    ...(harnesses ? { harnesses } : {}),
    ...(shapeTreeUri ? { shapeTreeUri } : {}),
    ...(links ? { links } : {}),
    spec,
    createdAt: existingCreatedAt ?? now,
    updatedAt: now
  };
}

function validateProvenance(raw: unknown, kind: CatalogKind): CatalogProvenance {
  const provenance = requireRecord(raw, 'provenance');
  const publisherWebId = requireSafeUrl(provenance.publisherWebId, 'provenance.publisherWebId', ['https:']);
  const version = requireString(provenance.version, 'provenance.version').trim();
  const sha256Raw = optionalString(provenance.sha256)?.toLowerCase();

  if (sha256Raw !== undefined && !SHA256_PATTERN.test(sha256Raw)) {
    throw new CatalogValidationError('provenance.sha256 must be a 64-character lowercase/uppercase hex SHA-256 digest');
  }

  if (kind === 'extension') {
    if (!SEMVER_LIKE_PATTERN.test(version)) {
      throw new CatalogValidationError('extension provenance.version must be an immutable semver version');
    }
    if (!sha256Raw) {
      throw new CatalogValidationError('extension provenance.sha256 is required');
    }
    if (provenance.requiresOwnerApproval !== true) {
      throw new CatalogValidationError('extension entries must set provenance.requiresOwnerApproval: true');
    }
  }

  const digestSource = provenance.digestSource;
  if (digestSource !== undefined && digestSource !== 'artifact-sha256' && digestSource !== 'manifest-sha256') {
    throw new CatalogValidationError('provenance.digestSource must be artifact-sha256 or manifest-sha256');
  }

  const sourceUrl = optionalHttpUrl(provenance.sourceUrl, 'provenance.sourceUrl', false);
  const publishedAt = optionalString(provenance.publishedAt) ?? new Date().toISOString();

  return {
    publisherWebId,
    version,
    ...(sha256Raw ? { sha256: sha256Raw } : {}),
    ...(digestSource ? { digestSource } : {}),
    ...(sourceUrl ? { sourceUrl } : {}),
    publishedAt,
    ...(kind === 'extension' || provenance.requiresOwnerApproval === true ? { requiresOwnerApproval: true } : {})
  };
}

function validateSpec(kind: CatalogKind, raw: unknown, provenance: CatalogProvenance): CatalogEntry['spec'] {
  const spec = requireRecord(raw, 'spec');

  switch (kind) {
    case 'human': {
      const webId = requireSafeUrl(spec.webId, 'spec.webId', ['https:']);
      const name = requireString(spec.name, 'spec.name').trim();
      const protocols = normalizeStringList(spec.protocols ?? [], 'spec.protocols');
      return {
        webId,
        name,
        ...(optionalHttpUrl(spec.avatar, 'spec.avatar', false) ? { avatar: optionalHttpUrl(spec.avatar, 'spec.avatar', false) } : {}),
        ...(optionalString(spec.bio) ? { bio: optionalString(spec.bio) } : {}),
        ...(optionalHttpUrl(spec.inbox, 'spec.inbox', true) ? { inbox: optionalHttpUrl(spec.inbox, 'spec.inbox', true) } : {}),
        ...(optionalHttpUrl(spec.oidcIssuer, 'spec.oidcIssuer', true) ? { oidcIssuer: optionalHttpUrl(spec.oidcIssuer, 'spec.oidcIssuer', true) } : {}),
        ...(optionalHttpUrl(spec.storage, 'spec.storage', true) ? { storage: optionalHttpUrl(spec.storage, 'spec.storage', true) } : {}),
        ...(optionalHttpUrl(spec.publicTypeIndex, 'spec.publicTypeIndex', true) ? { publicTypeIndex: optionalHttpUrl(spec.publicTypeIndex, 'spec.publicTypeIndex', true) } : {}),
        protocols
      };
    }

    case 'superagent': {
      if (spec.kind === 'worker' || spec.role === 'worker' || spec.agentRole === 'worker') {
        throw new CatalogValidationError('SuperAgent cards must not expose kind/role "worker"');
      }
      if (spec.visibility === 'private') {
        throw new CatalogValidationError('SuperAgent cards in discovery must expose only the public surface');
      }
      for (const forbidden of FORBIDDEN_AGENT_KEYS) {
        if (forbidden in spec) {
          throw new CatalogValidationError(`SuperAgent public card must not include private field "${forbidden}"`);
        }
      }
      if (spec.publicOnly !== undefined && spec.publicOnly !== true) {
        throw new CatalogValidationError('SuperAgent spec.publicOnly must be true');
      }

      const agentId = requireSafeUrl(spec.agentId, 'spec.agentId', ['https:']);
      const delegatedBy = requireSafeUrl(spec.delegatedBy, 'spec.delegatedBy', ['https:']);
      const capabilities = normalizeStringList(spec.capabilities, 'spec.capabilities');
      const protocols = normalizeStringList(spec.protocols, 'spec.protocols');
      const inbox = optionalHttpUrl(spec.inbox, 'spec.inbox', true);
      const endpoint = optionalHttpUrl(spec.endpoint, 'spec.endpoint', true);
      const cardUrl = optionalHttpUrl(spec.cardUrl, 'spec.cardUrl', true);

      return {
        agentId,
        delegatedBy,
        capabilities,
        protocols,
        ...(inbox ? { inbox } : {}),
        ...(endpoint ? { endpoint } : {}),
        ...(cardUrl ? { cardUrl } : {}),
        publicOnly: true
      };
    }

    case 'schema': {
      const vocabularyUri = requireSafeUrl(spec.vocabularyUri, 'spec.vocabularyUri', ['https:', 'http:']);
      const format = spec.format;
      if (format !== 'rdf-turtle' && format !== 'shacl' && format !== 'shex' && format !== 'jsonld' && format !== 'drizzle-solid') {
        throw new CatalogValidationError('schema spec.format must be rdf-turtle, shacl, shex, jsonld, or drizzle-solid');
      }
      const modelPackage = optionalString(spec.modelPackage);
      const className = optionalString(spec.className);
      const shapeUrl = optionalHttpUrl(spec.shapeUrl, 'spec.shapeUrl', true);
      const shapeTreeUri = optionalHttpUrl(spec.shapeTreeUri, 'spec.shapeTreeUri', true);
      const lens = spec.lens === undefined ? undefined : validateLens(spec.lens);

      return {
        vocabularyUri,
        format,
        ...(modelPackage ? { modelPackage } : {}),
        ...(className ? { className } : {}),
        ...(shapeUrl ? { shapeUrl } : {}),
        ...(shapeTreeUri ? { shapeTreeUri } : {}),
        ...(lens ? { lens } : {})
      };
    }

    case 'skill': {
      const skillMdUrl = requireSafeUrl(spec.skillMdUrl, 'spec.skillMdUrl', ['https:']);
      const compatibleHarnesses = normalizeStringList(spec.compatibleHarnesses, 'spec.compatibleHarnesses');
      if (compatibleHarnesses.length === 0) {
        throw new CatalogValidationError('skill spec.compatibleHarnesses must contain at least one harness');
      }
      const version = optionalString(spec.version) ?? provenance.version;
      const category = optionalString(spec.category);
      const entryCommand = optionalString(spec.entryCommand);

      return {
        skillMdUrl,
        compatibleHarnesses,
        version,
        ...(category ? { category } : {}),
        ...(entryCommand ? { entryCommand } : {})
      };
    }

    case 'mcp': {
      const transport = spec.transport;
      if (transport !== 'stdio' && transport !== 'sse' && transport !== 'streamable-http') {
        throw new CatalogValidationError('mcp spec.transport must be stdio, sse, or streamable-http');
      }
      const endpoint = optionalHttpUrl(spec.endpoint, 'spec.endpoint', true);
      const packageName = optionalString(spec.packageName);
      const tools = normalizeStringList(spec.tools ?? [], 'spec.tools');
      const envKeys = optionalStringList(spec.envKeys, 'spec.envKeys');

      return {
        transport,
        ...(endpoint ? { endpoint } : {}),
        ...(packageName ? { packageName } : {}),
        tools,
        ...(envKeys ? { envKeys } : {})
      };
    }

    case 'capture': {
      const sourceKind = requireString(spec.sourceKind, 'spec.sourceKind').trim();
      const targetShapeTreeUri = requireSafeUrl(spec.targetShapeTreeUri, 'spec.targetShapeTreeUri', ['https:', 'http:']);
      const targetModelClass = optionalString(spec.targetModelClass);
      if (typeof spec.incrementalCursor !== 'boolean') {
        throw new CatalogValidationError('capture spec.incrementalCursor must be a boolean');
      }
      const defaultSchedule = optionalString(spec.defaultSchedule);
      const supportedSourceSchemes = optionalStringList(spec.supportedSourceSchemes, 'spec.supportedSourceSchemes');
      const readerOutputs = optionalStringList(spec.readerOutputs, 'spec.readerOutputs') as
        ('text' | 'markdown' | 'structured')[] | undefined;

      if (readerOutputs) {
        for (const output of readerOutputs) {
          if (output !== 'text' && output !== 'markdown' && output !== 'structured') {
            throw new CatalogValidationError('capture spec.readerOutputs values must be text, markdown, or structured');
          }
        }
      }

      return {
        sourceKind,
        targetShapeTreeUri,
        ...(targetModelClass ? { targetModelClass } : {}),
        incrementalCursor: spec.incrementalCursor,
        ...(defaultSchedule ? { defaultSchedule } : {}),
        ...(readerOutputs ? { readerOutputs } : {}),
        ...(supportedSourceSchemes ? { supportedSourceSchemes } : {})
      };
    }

    case 'extension': {
      const extensionId = requireString(spec.extensionId, 'spec.extensionId').trim();
      const version = optionalString(spec.version) ?? provenance.version;
      if (!SEMVER_LIKE_PATTERN.test(version)) {
        throw new CatalogValidationError('extension spec.version must be an immutable semver version');
      }
      const sha256 = (optionalString(spec.sha256) ?? provenance.sha256)?.toLowerCase();
      if (!sha256 || !SHA256_PATTERN.test(sha256)) {
        throw new CatalogValidationError('extension spec.sha256 must be a valid 64-character hex SHA-256 digest');
      }
      if (spec.requiresOwnerApproval !== true) {
        throw new CatalogValidationError('extension spec.requiresOwnerApproval must be true');
      }
      const displayName = optionalString(spec.displayName);
      const sdkVersion = optionalString(spec.sdkVersion);
      const hostCapabilities = optionalStringList(spec.hostCapabilities, 'spec.hostCapabilities');
      const dataModels = optionalStringList(spec.dataModels, 'spec.dataModels');
      const contributes = spec.contributes === undefined ? undefined : validateContributes(spec.contributes);

      return {
        extensionId,
        version,
        sha256,
        requiresOwnerApproval: true,
        ...(displayName ? { displayName } : {}),
        ...(sdkVersion ? { sdkVersion } : {}),
        ...(hostCapabilities ? { hostCapabilities } : {}),
        ...(dataModels ? { dataModels } : {}),
        ...(contributes ? { contributes } : {})
      };
    }
  }
}

function validateContributes(raw: unknown) {
  const obj = requireRecord(raw, 'spec.contributes');
  const readers = optionalStringList(obj.readers, 'spec.contributes.readers');
  const sourceAccessors = optionalStringList(obj.sourceAccessors, 'spec.contributes.sourceAccessors');
  const runtimeCapabilities = optionalStringList(obj.runtimeCapabilities, 'spec.contributes.runtimeCapabilities');
  const tools = optionalStringList(obj.tools, 'spec.contributes.tools');
  const configSchemas = optionalStringList(obj.configSchemas, 'spec.contributes.configSchemas');
  const applets = optionalStringList(obj.applets, 'spec.contributes.applets');
  return {
    ...(readers ? { readers } : {}),
    ...(sourceAccessors ? { sourceAccessors } : {}),
    ...(runtimeCapabilities ? { runtimeCapabilities } : {}),
    ...(tools ? { tools } : {}),
    ...(configSchemas ? { configSchemas } : {}),
    ...(applets ? { applets } : {})
  };
}

function validateAccessNeeds(raw: unknown): AccessNeed[] {
  if (!Array.isArray(raw)) {
    throw new CatalogValidationError('accessNeeds must be an array');
  }
  return raw.map((item, idx) => {
    const rec = requireRecord(item, `accessNeeds[${idx}]`);
    const shapeTreeUri = requireSafeUrl(rec.shapeTreeUri, `accessNeeds[${idx}].shapeTreeUri`, ['https:', 'http:']);
    const modes = normalizeStringList(rec.accessModes, `accessNeeds[${idx}].accessModes`);
    if (modes.length === 0) {
      throw new CatalogValidationError(`accessNeeds[${idx}].accessModes must not be empty`);
    }
    for (const mode of modes) {
      if (!ACCESS_MODES.has(mode as AccessMode)) {
        throw new CatalogValidationError(`Invalid access mode "${mode}"`);
      }
    }
    const purpose = requireString(rec.purpose, `accessNeeds[${idx}].purpose`).trim();
    const required = rec.required === undefined ? true : Boolean(rec.required);
    return {
      shapeTreeUri,
      accessModes: modes as AccessMode[],
      purpose,
      required
    };
  });
}

function validateLens(raw: unknown): LensHint {
  const rec = requireRecord(raw, 'lens');
  const titleField = requireString(rec.titleField, 'lens.titleField').trim();
  const timeField = optionalString(rec.timeField);
  const summaryField = optionalString(rec.summaryField);
  const groupBy = optionalString(rec.groupBy);
  const icon = optionalString(rec.icon);
  return {
    titleField,
    ...(timeField ? { timeField } : {}),
    ...(summaryField ? { summaryField } : {}),
    ...(groupBy ? { groupBy } : {}),
    ...(icon ? { icon } : {})
  };
}

function validateLinks(raw: unknown): CatalogLinks {
  const rec = requireRecord(raw, 'links');
  const homepage = optionalHttpUrl(rec.homepage, 'links.homepage', false);
  const repository = optionalHttpUrl(rec.repository, 'links.repository', false);
  const docs = optionalHttpUrl(rec.docs, 'links.docs', false);
  return {
    ...(homepage ? { homepage } : {}),
    ...(repository ? { repository } : {}),
    ...(docs ? { docs } : {})
  };
}

function requireCatalogKind(value: unknown): CatalogKind {
  if (typeof value !== 'string' || !CATALOG_KINDS.includes(value as CatalogKind)) {
    throw new CatalogValidationError(`kind must be one of: ${CATALOG_KINDS.join(', ')}`);
  }
  return value as CatalogKind;
}

function requireTrustTier(value: unknown): TrustTier {
  if (typeof value !== 'string' || !TRUST_TIERS.has(value as TrustTier)) {
    throw new CatalogValidationError('trustTier must be official, verified, or community');
  }
  return value as TrustTier;
}

function requireRecord(value: unknown, field: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new CatalogValidationError(`${field} must be a JSON object`);
  }
  return value as Record<string, unknown>;
}

function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new CatalogValidationError(`${field} must be a non-empty string`);
  }
  return value;
}

function optionalString(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') {
    return undefined;
  }
  if (typeof value !== 'string') {
    throw new CatalogValidationError('Expected a string value');
  }
  return value.trim() || undefined;
}

function normalizeStringList(value: unknown, field: string): string[] {
  if (!Array.isArray(value)) {
    throw new CatalogValidationError(`${field} must be an array of strings`);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || !item.trim()) {
      throw new CatalogValidationError(`${field} items must be non-empty strings`);
    }
    const clean = item.trim();
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

function optionalStringList(value: unknown, field: string): string[] | undefined {
  if (value === undefined) {
    return undefined;
  }
  return normalizeStringList(value, field);
}

function requireSafeUrl(value: unknown, field: string, allowedProtocols: string[]): string {
  const raw = requireString(value, field).trim();
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    throw new CatalogValidationError(`${field} must be a valid URL`);
  }
  if (!allowedProtocols.includes(parsed.protocol)) {
    throw new CatalogValidationError(`${field} must use protocol ${allowedProtocols.join(' or ')}`);
  }
  return parsed.toString();
}

function optionalHttpUrl(value: unknown, field: string, allowHttp: boolean): string | undefined {
  const raw = optionalString(value);
  if (!raw) {
    return undefined;
  }
  return requireSafeUrl(raw, field, allowHttp ? ['https:', 'http:'] : ['https:']);
}
