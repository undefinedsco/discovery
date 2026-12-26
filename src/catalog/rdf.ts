import type { CatalogEntry, CatalogEntryDetail, CatalogListResponse, InstallSnippets } from './types.js';

export const DISCOVERY_BASE_IRI = 'https://discovery.undefineds.cn';

export const DISCOVERY_JSONLD_CONTEXT = {
  '@vocab': 'https://discovery.undefineds.cn/ns#',
  dcterms: 'http://purl.org/dc/terms/',
  foaf: 'http://xmlns.com/foaf/0.1/',
  ldp: 'http://www.w3.org/ns/ldp#',
  solid: 'http://www.w3.org/ns/solid/terms#',
  pim: 'http://www.w3.org/ns/pim/space#',
  interop: 'http://www.w3.org/ns/solid/interop#',
  schema: 'https://schema.org/',
  xsd: 'http://www.w3.org/2001/XMLSchema#',
  id: 'dcterms:identifier',
  iri: '@id',
  kind: 'entryKind',
  name: 'schema:name',
  summary: 'dcterms:abstract',
  description: 'dcterms:description',
  tags: 'schema:keywords',
  verified: 'isVerified',
  builtIn: 'isBuiltIn',
  trustTier: 'trustTier',
  shapeTreeUri: { '@id': 'interop:hasShapeTree', '@type': '@id' },
  protocols: 'supportedProtocol',
  harnesses: 'compatibleHarness',
  provenance: 'dcterms:provenance',
  publisherWebId: { '@id': 'dcterms:publisher', '@type': '@id' },
  version: 'schema:version',
  sha256: 'digestSha256',
  accessNeeds: 'interop:hasAccessNeed',
  updatedAt: { '@id': 'dcterms:modified', '@type': 'xsd:dateTime' },
  createdAt: { '@id': 'dcterms:created', '@type': 'xsd:dateTime' }
} as const;

export function buildInstallSnippets(entry: CatalogEntry, baseUrl = DISCOVERY_BASE_IRI): InstallSnippets {
  const entryUrl = `${baseUrl.replace(/\/$/u, '')}/api/v1/catalog/${encodeURIComponent(entry.id)}`;
  const spec = entry.spec as unknown as Record<string, unknown>;
  const repoOrSource = entry.links?.repository ?? entry.provenance.sourceUrl ?? entry.links?.docs ?? entry.links?.homepage;
  const jsonLdFetch = `curl -sS -H "Accept: application/ld+json" "${entryUrl}"`;
  const turtleFetch = `curl -sS -H "Accept: text/turtle" "${entryUrl}"`;

  const referenceLines: string[] = [];
  if (repoOrSource) {
    referenceLines.push(`# Source: ${repoOrSource}`);
  }
  if (entry.kind === 'extension') {
    const sha = typeof spec.sha256 === 'string' ? spec.sha256 : entry.provenance.sha256 ?? '';
    referenceLines.push(`# Version: ${entry.provenance.version}${sha ? ` (sha256: ${sha})` : ''}`);
    referenceLines.push('# Requires owner approval before enabling');
    referenceLines.push(jsonLdFetch);
  } else if (entry.kind === 'skill') {
    referenceLines.push(jsonLdFetch);
  } else if (entry.kind === 'schema') {
    const shapeUri = entry.shapeTreeUri ?? (typeof spec.vocabularyUri === 'string' ? spec.vocabularyUri : entry.iri);
    referenceLines.push(`# Shape/Vocabulary: ${shapeUri}`);
    referenceLines.push(turtleFetch);
  } else if (entry.kind === 'superagent') {
    const agentId = typeof spec.agentId === 'string' ? spec.agentId : entry.iri;
    referenceLines.push(`# Agent Card: ${agentId}`);
    referenceLines.push(jsonLdFetch);
  } else if (entry.kind === 'human') {
    const webId = typeof spec.webId === 'string' ? spec.webId : entry.provenance.publisherWebId;
    referenceLines.push(`# WebID: ${webId}`);
    referenceLines.push(turtleFetch);
  } else {
    referenceLines.push(turtleFetch);
  }

  return {
    xpodCli: referenceLines.join('\n'),
    solidTurtle: serializeEntryTurtle(entry),
    jsonLd: JSON.stringify(toJsonLdEntry(entry), null, 2),
    curl: jsonLdFetch
  };
}

export function toJsonLdEntry(entry: CatalogEntry | CatalogEntryDetail): Record<string, unknown> {
  return {
    '@context': DISCOVERY_JSONLD_CONTEXT,
    '@id': entry.iri,
    '@type': ['DiscoveryEntry', kindToRdfType(entry.kind)],
    id: entry.id,
    kind: entry.kind,
    name: entry.name,
    summary: entry.summary,
    ...(entry.description ? { description: entry.description } : {}),
    tags: entry.tags,
    verified: entry.verified,
    builtIn: entry.builtIn,
    trustTier: entry.trustTier,
    ...(entry.shapeTreeUri ? { shapeTreeUri: entry.shapeTreeUri } : {}),
    ...(entry.protocols?.length ? { protocols: entry.protocols } : {}),
    ...(entry.harnesses?.length ? { harnesses: entry.harnesses } : {}),
    provenance: entry.provenance,
    ...(entry.accessNeeds?.length ? { accessNeeds: entry.accessNeeds } : {}),
    ...(entry.lens ? { lens: entry.lens } : {}),
    ...(entry.links ? { links: entry.links } : {}),
    spec: entry.spec,
    createdAt: entry.createdAt,
    updatedAt: entry.updatedAt
  };
}

export function toJsonLdList(response: CatalogListResponse): Record<string, unknown> {
  return {
    '@context': DISCOVERY_JSONLD_CONTEXT,
    '@id': `${DISCOVERY_BASE_IRI}/api/v1/catalog`,
    '@type': 'DiscoveryCatalog',
    version: response.version,
    generatedAt: response.generatedAt,
    total: response.total,
    limit: response.limit,
    offset: response.offset,
    items: response.items.map(item => {
      const { '@context': _ctx, ...rest } = toJsonLdEntry(item);
      return rest;
    })
  };
}

const TURTLE_PREFIXES = [
  '@prefix disc: <https://discovery.undefineds.cn/ns#> .',
  '@prefix dcterms: <http://purl.org/dc/terms/> .',
  '@prefix foaf: <http://xmlns.com/foaf/0.1/> .',
  '@prefix ldp: <http://www.w3.org/ns/ldp#> .',
  '@prefix solid: <http://www.w3.org/ns/solid/terms#> .',
  '@prefix pim: <http://www.w3.org/ns/pim/space#> .',
  '@prefix interop: <http://www.w3.org/ns/solid/interop#> .',
  '@prefix schema: <https://schema.org/> .',
  '@prefix xsd: <http://www.w3.org/2001/XMLSchema#> .'
].join('\n');

export function serializeEntryTurtle(entry: CatalogEntry): string {
  return `${TURTLE_PREFIXES}\n\n${entryTriplesTurtle(entry)}\n`;
}

export function serializeListTurtle(response: CatalogListResponse): string {
  const members = response.items.map(item => `<${escapeIri(item.iri)}>`).join(', ');
  const header = [
    `<${DISCOVERY_BASE_IRI}/api/v1/catalog> a disc:DiscoveryCatalog ;`,
    `  disc:total ${response.total} ;`,
    `  dcterms:modified ${turtleLiteral(response.generatedAt)}^^xsd:dateTime${members ? ' ;' : ' .'}`
  ];
  if (members) {
    header.push(`  ldp:contains ${members} .`);
  }

  return [
    TURTLE_PREFIXES,
    header.join('\n'),
    ...response.items.map(entryTriplesTurtle)
  ].join('\n\n') + '\n';
}

function entryTriplesTurtle(entry: CatalogEntry): string {
  const lines: string[] = [
    `<${escapeIri(entry.iri)}> a disc:DiscoveryEntry, disc:${kindToRdfType(entry.kind)} ;`,
    `  dcterms:identifier ${turtleLiteral(entry.id)} ;`,
    `  disc:entryKind ${turtleLiteral(entry.kind)} ;`,
    `  schema:name ${turtleLiteral(entry.name)} ;`,
    `  dcterms:abstract ${turtleLiteral(entry.summary)} ;`,
    `  disc:isVerified ${entry.verified ? 'true' : 'false'} ;`,
    `  disc:isBuiltIn ${entry.builtIn ? 'true' : 'false'} ;`,
    `  disc:trustTier ${turtleLiteral(entry.trustTier)} ;`,
    `  dcterms:publisher <${escapeIri(entry.provenance.publisherWebId)}> ;`,
    `  schema:version ${turtleLiteral(entry.provenance.version)} ;`
  ];

  if (entry.provenance.sha256) {
    lines.push(`  disc:digestSha256 ${turtleLiteral(entry.provenance.sha256)} ;`);
  }

  if (entry.provenance.requiresOwnerApproval) {
    lines.push(`  disc:requiresOwnerApproval true ;`);
  }

  if (entry.shapeTreeUri) {
    lines.push(`  interop:hasShapeTree <${escapeIri(entry.shapeTreeUri)}> ;`);
  }

  if (entry.tags.length > 0) {
    lines.push(`  schema:keywords ${entry.tags.map(turtleLiteral).join(', ')} ;`);
  }

  if (entry.protocols && entry.protocols.length > 0) {
    lines.push(`  disc:supportedProtocol ${entry.protocols.map(turtleLiteral).join(', ')} ;`);
  }

  if (entry.harnesses && entry.harnesses.length > 0) {
    lines.push(`  disc:compatibleHarness ${entry.harnesses.map(turtleLiteral).join(', ')} ;`);
  }

  const spec = entry.spec as unknown as Record<string, unknown>;
  if (entry.kind === 'human') {
    if (typeof spec.webId === 'string') lines.push(`  disc:webId <${escapeIri(spec.webId)}> ;`);
    if (typeof spec.inbox === 'string') lines.push(`  ldp:inbox <${escapeIri(spec.inbox)}> ;`);
    if (typeof spec.storage === 'string') lines.push(`  pim:storage <${escapeIri(spec.storage)}> ;`);
    if (typeof spec.oidcIssuer === 'string') lines.push(`  solid:oidcIssuer <${escapeIri(spec.oidcIssuer)}> ;`);
    if (typeof spec.publicTypeIndex === 'string') lines.push(`  solid:publicTypeIndex <${escapeIri(spec.publicTypeIndex)}> ;`);
  } else if (entry.kind === 'superagent') {
    if (typeof spec.agentId === 'string') lines.push(`  disc:agentId <${escapeIri(spec.agentId)}> ;`);
    if (typeof spec.delegatedBy === 'string') lines.push(`  disc:delegatedBy <${escapeIri(spec.delegatedBy)}> ;`);
  } else if (entry.kind === 'schema') {
    if (typeof spec.vocabularyUri === 'string') lines.push(`  disc:vocabularyUri <${escapeIri(spec.vocabularyUri)}> ;`);
  } else if (entry.kind === 'skill') {
    if (typeof spec.skillMdUrl === 'string') lines.push(`  disc:skillMdUrl <${escapeIri(spec.skillMdUrl)}> ;`);
  } else if (entry.kind === 'extension') {
    if (typeof spec.extensionId === 'string') lines.push(`  disc:extensionId <${escapeIri(spec.extensionId)}> ;`);
  }

  if (entry.accessNeeds && entry.accessNeeds.length > 0) {
    const needBlocks = entry.accessNeeds.map(need =>
      `[ a interop:AccessNeed ; interop:registeredShapeTree <${escapeIri(need.shapeTreeUri)}> ; disc:accessModes ${need.accessModes.map(turtleLiteral).join(', ')} ; dcterms:description ${turtleLiteral(need.purpose)} ; disc:required ${need.required ? 'true' : 'false'} ]`
    );
    lines.push(`  interop:hasAccessNeed ${needBlocks.join(', ')} ;`);
  }

  lines.push(`  dcterms:created ${turtleLiteral(entry.createdAt)}^^xsd:dateTime ;`);
  lines.push(`  dcterms:modified ${turtleLiteral(entry.updatedAt)}^^xsd:dateTime .`);
  return lines.join('\n');
}

function kindToRdfType(kind: CatalogEntry['kind']): string {
  switch (kind) {
    case 'human':
      return 'HumanProfile';
    case 'superagent':
      return 'SuperAgentCard';
    case 'schema':
      return 'SchemaDefinition';
    case 'skill':
      return 'AgentSkill';
    case 'mcp':
      return 'McpIntegration';
    case 'capture':
      return 'CapturePlugin';
    case 'extension':
      return 'ReviewedExtension';
  }
}

function turtleLiteral(value: string): string {
  return `"${value
    .replace(/\\/gu, '\\\\')
    .replace(/"/gu, '\\"')
    .replace(/\r/gu, '\\r')
    .replace(/\n/gu, '\\n')}"`;
}

function escapeIri(value: string): string {
  return value.replace(/[<>"{}|\\^`\s]/gu, ch => encodeURIComponent(ch));
}

export function negotiateFormat(acceptHeader?: string): 'json' | 'jsonld' | 'turtle' {
  if (!acceptHeader) {
    return 'json';
  }
  const normalized = acceptHeader.toLowerCase();
  const turtleIdx = normalized.indexOf('text/turtle');
  const jsonLdIdx = normalized.indexOf('application/ld+json');
  const jsonIdx = normalized.indexOf('application/json');

  if (turtleIdx !== -1 && (jsonLdIdx === -1 || turtleIdx < jsonLdIdx) && (jsonIdx === -1 || turtleIdx < jsonIdx)) {
    return 'turtle';
  }
  if (jsonLdIdx !== -1 && (jsonIdx === -1 || jsonLdIdx < jsonIdx)) {
    return 'jsonld';
  }
  return 'json';
}
