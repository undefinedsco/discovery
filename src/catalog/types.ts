export const CATALOG_KINDS = [
  'human',
  'superagent',
  'schema',
  'skill',
  'mcp',
  'capture',
  'extension'
] as const;

export type CatalogKind = (typeof CATALOG_KINDS)[number];

export type TrustTier = 'official' | 'verified' | 'community';

export type AccessMode = 'Read' | 'Write' | 'Append' | 'Create' | 'Update' | 'Delete';

export interface AccessNeed {
  shapeTreeUri: string;
  accessModes: AccessMode[];
  purpose: string;
  required: boolean;
}

export interface LensHint {
  titleField: string;
  timeField?: string;
  summaryField?: string;
  groupBy?: string;
  icon?: string;
}

export interface CatalogProvenance {
  publisherWebId: string;
  version: string;
  sha256?: string;
  digestSource?: 'artifact-sha256' | 'manifest-sha256';
  sourceUrl?: string;
  publishedAt: string;
  requiresOwnerApproval?: boolean;
}

export interface HumanProfileSpec {
  webId: string;
  name: string;
  avatar?: string;
  bio?: string;
  inbox?: string;
  oidcIssuer?: string;
  storage?: string;
  publicTypeIndex?: string;
  protocols: string[];
}

export interface SuperAgentSpec {
  agentId: string;
  delegatedBy: string;
  capabilities: string[];
  protocols: string[];
  inbox?: string;
  endpoint?: string;
  cardUrl?: string;
  publicOnly: true;
}

export interface SchemaSpec {
  vocabularyUri: string;
  modelPackage?: string;
  className?: string;
  shapeUrl?: string;
  shapeTreeUri?: string;
  format: 'rdf-turtle' | 'shacl' | 'shex' | 'jsonld' | 'drizzle-solid';
  lens?: LensHint;
}

export interface SkillSpec {
  skillMdUrl: string;
  compatibleHarnesses: string[];
  version: string;
  category?: string;
  entryCommand?: string;
}

export interface McpSpec {
  transport: 'stdio' | 'sse' | 'streamable-http';
  endpoint?: string;
  packageName?: string;
  tools: string[];
  envKeys?: string[];
}

export interface CaptureSpec {
  sourceKind: string;
  targetShapeTreeUri: string;
  targetModelClass?: string;
  incrementalCursor: boolean;
  defaultSchedule?: string;
  readerOutputs?: ('text' | 'markdown' | 'structured')[];
  supportedSourceSchemes?: string[];
}

export interface ExtensionContributionSummary {
  readers?: string[];
  sourceAccessors?: string[];
  runtimeCapabilities?: string[];
  tools?: string[];
  configSchemas?: string[];
  applets?: string[];
}

export interface ExtensionSpec {
  extensionId: string;
  displayName?: string;
  version: string;
  sdkVersion?: string;
  sha256: string;
  requiresOwnerApproval: true;
  hostCapabilities?: string[];
  dataModels?: string[];
  contributes?: ExtensionContributionSummary;
}

export type CatalogEntrySpec =
  | HumanProfileSpec
  | SuperAgentSpec
  | SchemaSpec
  | SkillSpec
  | McpSpec
  | CaptureSpec
  | ExtensionSpec;

export interface CatalogLinks {
  homepage?: string;
  repository?: string;
  docs?: string;
}

export interface CatalogEntry<K extends CatalogKind = CatalogKind> {
  id: string;
  iri: string;
  kind: K;
  name: string;
  summary: string;
  description?: string;
  tags: string[];
  verified: boolean;
  builtIn: boolean;
  trustTier: TrustTier;
  provenance: CatalogProvenance;
  accessNeeds?: AccessNeed[];
  lens?: LensHint;
  protocols?: string[];
  harnesses?: string[];
  shapeTreeUri?: string;
  links?: CatalogLinks;
  spec: CatalogEntrySpec;
  createdAt: string;
  updatedAt: string;
}

export interface InstallSnippets {
  xpodCli: string;
  solidTurtle: string;
  jsonLd: string;
  curl: string;
}

export interface CatalogEntryDetail extends CatalogEntry {
  installSnippets: InstallSnippets;
}

export interface CatalogQuery {
  kind?: CatalogKind;
  q?: string;
  tag?: string;
  harness?: string;
  shapeTree?: string;
  protocol?: string;
  verifiedOnly?: boolean;
  limit?: number;
  offset?: number;
}

export interface CatalogListResponse {
  version: 1;
  generatedAt: string;
  total: number;
  limit: number;
  offset: number;
  items: CatalogEntry[];
}

export interface CatalogStatsResponse {
  version: 1;
  generatedAt: string;
  total: number;
  verifiedCount: number;
  builtInCount: number;
  countsByKind: Record<CatalogKind, number>;
}

export interface ResolvedAgentCard {
  id?: string;
  name?: string;
  url?: string;
  delegatedBy?: string;
  protocols: string[];
  capabilities: string[];
}

export interface ResolveProfileResult {
  requestedUrl: string;
  resolvedUrl: string;
  fetchedAt: string;
  contentType: string;
  webId?: string;
  name?: string;
  avatar?: string;
  storage?: string[];
  oidcIssuer?: string[];
  inbox?: string[];
  publicTypeIndex?: string[];
  privateTypeIndex?: string[];
  registrySet?: string[];
  storageDescription?: {
    url: string;
    available: boolean;
    contentType?: string;
    title?: string;
  };
  agentCards: ResolvedAgentCard[];
  fetchedUrls: string[];
  warnings: string[];
}

export interface CatalogStore {
  migrateCatalog(): Promise<void>;
  listCatalogEntries(): Promise<CatalogEntry[]>;
  getCatalogEntry(id: string): Promise<CatalogEntry | null>;
  upsertCatalogEntry(entry: CatalogEntry): Promise<void>;
  deleteCatalogEntry(id: string): Promise<boolean>;
}
