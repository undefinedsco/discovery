import { createHash } from 'node:crypto';
import { DISCOVERY_BASE_IRI } from './rdf.js';
import type { CatalogEntry } from './types.js';

const SEED_TIMESTAMP = '2026-12-25T00:00:00.000Z';
const UNDEFINEDS_PUBLISHER = 'https://undefineds.cn/profile/card#me';
const SOLID_SPEC_PUBLISHER = 'https://solidproject.org/TR/profile#org';

function manifestSha256(seedKey: string): string {
  return createHash('sha256').update(`undefineds-discovery-manifest:v1:${seedKey}`).digest('hex');
}

export function buildSeedCatalog(): CatalogEntry[] {
  return [
    {
      id: 'undefineds-official-webid',
      iri: `${DISCOVERY_BASE_IRI}/catalog/undefineds-official-webid`,
      kind: 'human',
      name: 'Undefineds Official WebID (Reference)',
      summary: 'Reference Solid WebID Profile layout showing OIDC issuer, storage, inbox, and public TypeIndex bindings.',
      description: 'Official reference profile card illustrating how Xpod / Solid identities advertise public endpoints without exposing private containers or credentials.',
      tags: ['solid', 'webid', 'reference', 'xpod'],
      verified: true,
      builtIn: true,
      trustTier: 'official',
      protocols: ['solid-oidc', 'ldp-inbox', 'webid-profile'],
      provenance: {
        publisherWebId: UNDEFINEDS_PUBLISHER,
        version: '1.0.0',
        sourceUrl: 'https://undefineds.cn',
        publishedAt: SEED_TIMESTAMP
      },
      links: {
        homepage: 'https://undefineds.cn',
        docs: 'https://solidproject.org/TR/webid-profile'
      },
      spec: {
        webId: UNDEFINEDS_PUBLISHER,
        name: 'Undefineds',
        bio: 'Personal data sovereignty infrastructure powered by Xpod and Solid Protocol.',
        inbox: 'https://undefineds.cn/inbox/',
        oidcIssuer: 'https://id.undefineds.cn',
        storage: 'https://undefineds.cn/pod/',
        publicTypeIndex: 'https://undefineds.cn/settings/publicTypeIndex.ttl',
        protocols: ['solid-oidc', 'ldp-inbox', 'webid-profile']
      },
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP
    },
    {
      id: 'linx-superagent-card',
      iri: `${DISCOVERY_BASE_IRI}/catalog/linx-superagent-card`,
      kind: 'superagent',
      name: 'LinX Personal SuperAgent',
      summary: 'Owner-delegated SuperAgent public card (A2A + Solid RDF compatible). Never exposes private memory or internal workers.',
      description: 'Canonical public surface descriptor for a user-owned LinX SuperAgent communicating over Matrix, LDP Inbox, and P2P signaling with minimal SAI-scoped permissions.',
      tags: ['superagent', 'a2a', 'linx', 'poa', 'matrix'],
      verified: true,
      builtIn: true,
      trustTier: 'official',
      protocols: ['matrix', 'ldp-inbox', 'p2p-signaling'],
      harnesses: ['pi', 'agy', 'claude', 'codex'],
      accessNeeds: [
        {
          shapeTreeUri: 'https://undefineds.cn/shapetrees/inbox-message',
          accessModes: ['Read', 'Append'],
          purpose: 'Exchange signed coordination messages through the owner LDP inbox.',
          required: true
        },
        {
          shapeTreeUri: 'https://undefineds.cn/shapetrees/symphony-task',
          accessModes: ['Read', 'Write'],
          purpose: 'Track delegated high-level tasks and status updates.',
          required: false
        }
      ],
      provenance: {
        publisherWebId: UNDEFINEDS_PUBLISHER,
        version: '0.3.0',
        sha256: manifestSha256('linx-superagent-card@0.3.0'),
        digestSource: 'manifest-sha256',
        sourceUrl: 'https://github.com/undefinedsco/discovery',
        publishedAt: SEED_TIMESTAMP
      },
      links: {
        homepage: 'https://undefineds.cn',
        repository: 'https://github.com/undefinedsco'
      },
      spec: {
        agentId: 'https://undefineds.cn/agents/linx-superagent#card',
        delegatedBy: UNDEFINEDS_PUBLISHER,
        capabilities: ['inbox-triage', 'task-coordination', 'cross-pod-handshake', 'calendar-summary'],
        protocols: ['matrix', 'ldp-inbox', 'p2p-signaling'],
        inbox: 'https://undefineds.cn/agents/linx-superagent/inbox/',
        cardUrl: 'https://undefineds.cn/.well-known/agent.json',
        publicOnly: true
      },
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP
    },
    {
      id: 'xpod-concierge-agent',
      iri: `${DISCOVERY_BASE_IRI}/catalog/xpod-concierge-agent`,
      kind: 'superagent',
      name: 'Xpod Pod Concierge Agent',
      summary: 'Reference discovery & onboarding SuperAgent for verifying Pod readiness, TypeIndex registration, and ShapeTree grants.',
      description: 'Public A2A-compatible agent card demonstrating read-only diagnostics and consent-gated Solid Interop discovery.',
      tags: ['superagent', 'xpod', 'interop', 'diagnostics'],
      verified: true,
      builtIn: true,
      trustTier: 'official',
      protocols: ['ldp-inbox', 'matrix'],
      harnesses: ['pi', 'claude', 'cursor'],
      accessNeeds: [
        {
          shapeTreeUri: 'http://www.w3.org/ns/solid/interop#DataRegistry',
          accessModes: ['Read'],
          purpose: 'Inspect public ShapeTree registrations to suggest compatible apps.',
          required: true
        }
      ],
      provenance: {
        publisherWebId: UNDEFINEDS_PUBLISHER,
        version: '0.1.0',
        sha256: manifestSha256('xpod-concierge-agent@0.1.0'),
        digestSource: 'manifest-sha256',
        publishedAt: SEED_TIMESTAMP
      },
      links: {
        repository: 'https://github.com/undefinedsco'
      },
      spec: {
        agentId: 'https://undefineds.cn/agents/xpod-concierge#card',
        delegatedBy: UNDEFINEDS_PUBLISHER,
        capabilities: ['pod-health-check', 'typeindex-audit', 'sai-grant-guidance'],
        protocols: ['ldp-inbox', 'matrix'],
        cardUrl: 'https://discovery.undefineds.cn/api/v1/catalog/xpod-concierge-agent',
        publicOnly: true
      },
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP
    },
    {
      id: 'schema-symphony-task',
      iri: `${DISCOVERY_BASE_IRI}/catalog/schema-symphony-task`,
      kind: 'schema',
      name: 'Symphony Task & Run Schema',
      summary: 'Structured RDF / drizzle-solid schema for multi-step agent tasks, statuses, artifacts, and run lineage.',
      description: 'Shared task data model used across Xpod applets and agent workflows, paired with lightweight Lens display hints for consistent list rendering.',
      tags: ['schema', 'symphony', 'tasks', 'drizzle-solid', 'lens'],
      verified: true,
      builtIn: true,
      trustTier: 'official',
      shapeTreeUri: 'https://undefineds.cn/shapetrees/symphony-task',
      lens: {
        titleField: 'title',
        timeField: 'updatedAt',
        summaryField: 'status',
        groupBy: 'workspace',
        icon: 'workflow'
      },
      provenance: {
        publisherWebId: UNDEFINEDS_PUBLISHER,
        version: '0.2.65',
        sourceUrl: 'https://undefineds.cn/ns/symphony',
        publishedAt: SEED_TIMESTAMP
      },
      links: {
        docs: 'https://undefineds.cn/ns/symphony'
      },
      spec: {
        vocabularyUri: 'https://undefineds.cn/ns/symphony#Task',
        modelPackage: '@undefineds.co/models',
        className: 'SymphonyTask',
        shapeTreeUri: 'https://undefineds.cn/shapetrees/symphony-task',
        format: 'drizzle-solid',
        lens: {
          titleField: 'title',
          timeField: 'updatedAt',
          summaryField: 'status',
          groupBy: 'workspace',
          icon: 'workflow'
        }
      },
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP
    },
    {
      id: 'schema-capture-event',
      iri: `${DISCOVERY_BASE_IRI}/catalog/schema-capture-event`,
      kind: 'schema',
      name: 'Pod Capture Event Schema',
      summary: 'Canonical schema for ingested articles, notes, bookmarks, and cursor-tracked capture records stored in a Solid Pod.',
      description: 'Defines source URI provenance, content hashes, incremental sync cursor tokens, and normalized summary fields for Capture plugins.',
      tags: ['schema', 'capture', 'ingestion', 'drizzle-solid', 'lens'],
      verified: true,
      builtIn: true,
      trustTier: 'official',
      shapeTreeUri: 'https://undefineds.cn/shapetrees/capture-event',
      lens: {
        titleField: 'title',
        timeField: 'capturedAt',
        summaryField: 'excerpt',
        groupBy: 'sourceKind',
        icon: 'inbox'
      },
      provenance: {
        publisherWebId: UNDEFINEDS_PUBLISHER,
        version: '0.2.65',
        sourceUrl: 'https://undefineds.cn/ns/capture',
        publishedAt: SEED_TIMESTAMP
      },
      spec: {
        vocabularyUri: 'https://undefineds.cn/ns/capture#CaptureEvent',
        modelPackage: '@undefineds.co/models',
        className: 'CaptureEvent',
        shapeTreeUri: 'https://undefineds.cn/shapetrees/capture-event',
        format: 'drizzle-solid',
        lens: {
          titleField: 'title',
          timeField: 'capturedAt',
          summaryField: 'excerpt',
          groupBy: 'sourceKind',
          icon: 'inbox'
        }
      },
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP
    },
    {
      id: 'schema-ai-model-provider',
      iri: `${DISCOVERY_BASE_IRI}/catalog/schema-ai-model-provider`,
      kind: 'schema',
      name: 'AI Model Provider Pod Schema',
      summary: 'User-owned Pod schema for AI provider endpoints, proxy settings, default models, and encrypted key references.',
      description: 'Used by Xpod so AI credentials and proxy preferences always live inside the user Pod rather than global server environment variables.',
      tags: ['schema', 'ai', 'model-provider', 'drizzle-solid'],
      verified: true,
      builtIn: true,
      trustTier: 'official',
      shapeTreeUri: 'https://undefineds.cn/shapetrees/ai-provider',
      lens: {
        titleField: 'displayName',
        timeField: 'updatedAt',
        summaryField: 'defaultModel',
        groupBy: 'protocol'
      },
      provenance: {
        publisherWebId: UNDEFINEDS_PUBLISHER,
        version: '0.2.65',
        publishedAt: SEED_TIMESTAMP
      },
      spec: {
        vocabularyUri: 'https://undefineds.cn/ns/ai#ModelProvider',
        modelPackage: '@undefineds.co/models',
        className: 'ModelProvider',
        shapeTreeUri: 'https://undefineds.cn/shapetrees/ai-provider',
        format: 'drizzle-solid',
        lens: {
          titleField: 'displayName',
          timeField: 'updatedAt',
          summaryField: 'defaultModel',
          groupBy: 'protocol'
        }
      },
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP
    },
    {
      id: 'schema-solid-sai-shapetrees',
      iri: `${DISCOVERY_BASE_IRI}/catalog/schema-solid-sai-shapetrees`,
      kind: 'schema',
      name: 'Solid TypeIndex & SAI ShapeTrees',
      summary: 'W3C Solid Application Interoperability (SAI) vocabulary for DataRegistry, AccessNeedGroup, and ShapeTree declarations.',
      description: 'Foundational standard enabling least-privilege consent flows between Solid Pods, apps, MCP servers, and SuperAgents.',
      tags: ['solid', 'sai', 'interop', 'shapetree', 'shacl'],
      verified: true,
      builtIn: true,
      trustTier: 'verified',
      shapeTreeUri: 'http://www.w3.org/ns/solid/interop#DataRegistry',
      provenance: {
        publisherWebId: SOLID_SPEC_PUBLISHER,
        version: '1.0.0',
        sourceUrl: 'https://solid.github.io/data-interoperability-panel/specification/',
        publishedAt: SEED_TIMESTAMP
      },
      links: {
        docs: 'https://solid.github.io/data-interoperability-panel/specification/'
      },
      spec: {
        vocabularyUri: 'http://www.w3.org/ns/solid/interop#',
        className: 'AccessNeedGroup',
        shapeTreeUri: 'http://www.w3.org/ns/solid/interop#DataRegistry',
        format: 'shacl'
      },
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP
    },
    {
      id: 'skill-xpod-cli',
      iri: `${DISCOVERY_BASE_IRI}/catalog/skill-xpod-cli`,
      kind: 'skill',
      name: 'xpod-cli Operations Skill',
      summary: 'Portable SKILL.md teaching AI coding harnesses how to inspect Pods, manage local Xpod runtimes, and validate configs.',
      description: 'Works across Pi, Antigravity, Claude Code, Codex, and Cursor using zero-vendor-lock Markdown instructions.',
      tags: ['skill', 'xpod', 'cli', 'solid', 'pod'],
      verified: true,
      builtIn: true,
      trustTier: 'official',
      harnesses: ['pi', 'agy', 'claude', 'codex', 'cursor'],
      provenance: {
        publisherWebId: UNDEFINEDS_PUBLISHER,
        version: '0.2.0',
        sha256: manifestSha256('skill-xpod-cli@0.2.0'),
        digestSource: 'manifest-sha256',
        sourceUrl: 'https://github.com/undefinedsco',
        publishedAt: SEED_TIMESTAMP
      },
      spec: {
        skillMdUrl: 'https://undefineds.cn/skills/xpod-cli/SKILL.md',
        compatibleHarnesses: ['pi', 'agy', 'claude', 'codex', 'cursor'],
        version: '0.2.0',
        category: 'infrastructure',
        entryCommand: 'xpod status'
      },
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP
    },
    {
      id: 'skill-symphony',
      iri: `${DISCOVERY_BASE_IRI}/catalog/skill-symphony`,
      kind: 'skill',
      name: 'Symphony Multi-Agent Skill',
      summary: 'Portable orchestration playbook for breaking tasks into Pod-backed milestones, verifying results, and coordinating handoffs.',
      description: 'Encodes disciplined verification and clear ownership boundaries so harnesses stay aligned with Solid data ownership.',
      tags: ['skill', 'symphony', 'orchestration', 'workflow'],
      verified: true,
      builtIn: true,
      trustTier: 'official',
      harnesses: ['pi', 'agy', 'claude', 'codex', 'cursor'],
      provenance: {
        publisherWebId: UNDEFINEDS_PUBLISHER,
        version: '0.1.5',
        sha256: manifestSha256('skill-symphony@0.1.5'),
        digestSource: 'manifest-sha256',
        publishedAt: SEED_TIMESTAMP
      },
      spec: {
        skillMdUrl: 'https://undefineds.cn/skills/symphony/SKILL.md',
        compatibleHarnesses: ['pi', 'agy', 'claude', 'codex', 'cursor'],
        version: '0.1.5',
        category: 'orchestration'
      },
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP
    },
    {
      id: 'skill-solid-pod-inspect',
      iri: `${DISCOVERY_BASE_IRI}/catalog/skill-solid-pod-inspect`,
      kind: 'skill',
      name: 'Solid WebID & TypeIndex Inspector Skill',
      summary: 'Lightweight skill for resolving public WebID profiles, OIDC issuers, storage descriptions, and ShapeTree registrations.',
      description: 'Guides agents to use read-only Solid discovery protocols and SSRF-safe resolution before requesting write access.',
      tags: ['skill', 'solid', 'webid', 'discovery'],
      verified: true,
      builtIn: true,
      trustTier: 'official',
      harnesses: ['pi', 'agy', 'claude', 'codex', 'cursor'],
      protocols: ['webid-profile', 'solid-oidc'],
      provenance: {
        publisherWebId: UNDEFINEDS_PUBLISHER,
        version: '0.1.0',
        sha256: manifestSha256('skill-solid-pod-inspect@0.1.0'),
        digestSource: 'manifest-sha256',
        publishedAt: SEED_TIMESTAMP
      },
      spec: {
        skillMdUrl: 'https://undefineds.cn/skills/solid-pod-inspect/SKILL.md',
        compatibleHarnesses: ['pi', 'agy', 'claude', 'codex', 'cursor'],
        version: '0.1.0',
        category: 'discovery'
      },
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP
    },
    {
      id: 'mcp-xpod-pod-gateway',
      iri: `${DISCOVERY_BASE_IRI}/catalog/mcp-xpod-pod-gateway`,
      kind: 'mcp',
      name: 'Xpod Pod MCP Server',
      summary: 'Streamable HTTP MCP server exposing scoped Solid Pod reads, SPARQL queries, and inbox posts under SAI AccessNeeds.',
      description: 'Requires explicit owner consent per ShapeTree. Never bypasses Solid ACL/ACP or reads private containers without a grant.',
      tags: ['mcp', 'solid', 'pod', 'sai', 'streamable-http'],
      verified: true,
      builtIn: true,
      trustTier: 'official',
      protocols: ['mcp', 'streamable-http', 'solid-oidc'],
      harnesses: ['claude', 'cursor', 'codex', 'agy', 'pi'],
      accessNeeds: [
        {
          shapeTreeUri: 'https://undefineds.cn/shapetrees/capture-event',
          accessModes: ['Read'],
          purpose: 'Search captured articles, notes, and bookmarks from the owner Pod.',
          required: false
        },
        {
          shapeTreeUri: 'https://undefineds.cn/shapetrees/symphony-task',
          accessModes: ['Read', 'Write'],
          purpose: 'Create and update user-approved tasks inside the Pod.',
          required: false
        }
      ],
      provenance: {
        publisherWebId: UNDEFINEDS_PUBLISHER,
        version: '0.2.0',
        publishedAt: SEED_TIMESTAMP
      },
      spec: {
        transport: 'streamable-http',
        endpoint: 'https://pod.undefineds.cn/mcp',
        tools: ['pod_read_resource', 'pod_query_collection', 'pod_append_inbox', 'pod_list_shapetrees'],
        envKeys: ['XPOD_POD_URL', 'SOLID_OIDC_CLIENT_ID']
      },
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP
    },
    {
      id: 'mcp-undefineds-discovery',
      iri: `${DISCOVERY_BASE_IRI}/catalog/mcp-undefineds-discovery`,
      kind: 'mcp',
      name: 'Undefineds Discovery MCP',
      summary: 'Read-only MCP integration wrapping discovery.undefineds.cn catalog search, LLM model metadata, and WebID resolution.',
      description: 'Zero Pod write permissions required — exposes only public registry lookups and SSRF-guarded WebID inspection.',
      tags: ['mcp', 'discovery', 'webid', 'models'],
      verified: true,
      builtIn: true,
      trustTier: 'official',
      protocols: ['mcp', 'streamable-http'],
      harnesses: ['claude', 'cursor', 'codex', 'agy', 'pi'],
      accessNeeds: [],
      provenance: {
        publisherWebId: UNDEFINEDS_PUBLISHER,
        version: '0.1.0',
        publishedAt: SEED_TIMESTAMP
      },
      links: {
        homepage: DISCOVERY_BASE_IRI,
        repository: 'https://github.com/undefinedsco/discovery'
      },
      spec: {
        transport: 'streamable-http',
        endpoint: `${DISCOVERY_BASE_IRI}/api/v1/catalog`,
        tools: ['discovery_search_catalog', 'discovery_get_entry', 'discovery_resolve_webid', 'discovery_list_models']
      },
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP
    },
    {
      id: 'capture-rss-atom',
      iri: `${DISCOVERY_BASE_IRI}/catalog/capture-rss-atom`,
      kind: 'capture',
      name: 'RSS / Atom Feed Capture',
      summary: 'Incremental feed reader plugin ingesting RSS/Atom entries into the Pod CaptureEvent ShapeTree.',
      description: 'Tracks ETag/Last-Modified and entry GUID cursors so repeated runs stay idempotent and low-bandwidth.',
      tags: ['capture', 'rss', 'atom', 'incremental', 'reader'],
      verified: true,
      builtIn: true,
      trustTier: 'official',
      shapeTreeUri: 'https://undefineds.cn/shapetrees/capture-event',
      protocols: ['http', 'https', 'rss', 'atom'],
      accessNeeds: [
        {
          shapeTreeUri: 'https://undefineds.cn/shapetrees/capture-event',
          accessModes: ['Read', 'Create', 'Update'],
          purpose: 'Store new feed items and update cursor state without touching unrelated Pod containers.',
          required: true
        }
      ],
      provenance: {
        publisherWebId: UNDEFINEDS_PUBLISHER,
        version: '0.2.0',
        sha256: manifestSha256('capture-rss-atom@0.2.0'),
        digestSource: 'manifest-sha256',
        publishedAt: SEED_TIMESTAMP
      },
      spec: {
        sourceKind: 'rss-atom',
        targetShapeTreeUri: 'https://undefineds.cn/shapetrees/capture-event',
        targetModelClass: 'CaptureEvent',
        incrementalCursor: true,
        defaultSchedule: '0 */2 * * *',
        readerOutputs: ['markdown', 'structured'],
        supportedSourceSchemes: ['https', 'http']
      },
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP
    },
    {
      id: 'capture-markdown-vault',
      iri: `${DISCOVERY_BASE_IRI}/catalog/capture-markdown-vault`,
      kind: 'capture',
      name: 'Markdown / Notes Vault Capture',
      summary: 'Local-first directory watcher ingesting Markdown notes and frontmatter metadata into your Pod with SHA-256 deduplication.',
      description: 'Preserves wikilinks, tags, and modification timestamps while syncing incrementally via content-hash cursors.',
      tags: ['capture', 'markdown', 'notes', 'local-first'],
      verified: true,
      builtIn: true,
      trustTier: 'official',
      shapeTreeUri: 'https://undefineds.cn/shapetrees/capture-event',
      accessNeeds: [
        {
          shapeTreeUri: 'https://undefineds.cn/shapetrees/capture-event',
          accessModes: ['Read', 'Create', 'Update'],
          purpose: 'Persist normalized Markdown notes and frontmatter indexes.',
          required: true
        }
      ],
      provenance: {
        publisherWebId: UNDEFINEDS_PUBLISHER,
        version: '0.1.3',
        sha256: manifestSha256('capture-markdown-vault@0.1.3'),
        digestSource: 'manifest-sha256',
        publishedAt: SEED_TIMESTAMP
      },
      spec: {
        sourceKind: 'markdown-vault',
        targetShapeTreeUri: 'https://undefineds.cn/shapetrees/capture-event',
        targetModelClass: 'CaptureEvent',
        incrementalCursor: true,
        defaultSchedule: '*/30 * * * *',
        readerOutputs: ['markdown', 'text', 'structured'],
        supportedSourceSchemes: ['file']
      },
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP
    },
    {
      id: 'capture-web-bookmarks',
      iri: `${DISCOVERY_BASE_IRI}/catalog/capture-web-bookmarks`,
      kind: 'capture',
      name: 'Web Bookmark & Reading Capture',
      summary: 'Clean article extraction & bookmark sync plugin writing structured reading history into the Pod.',
      description: 'Supports browser export files and HTTPS URLs with incremental timestamp cursors and strict provenance tagging.',
      tags: ['capture', 'bookmarks', 'reading', 'web'],
      verified: true,
      builtIn: true,
      trustTier: 'official',
      shapeTreeUri: 'https://undefineds.cn/shapetrees/capture-event',
      accessNeeds: [
        {
          shapeTreeUri: 'https://undefineds.cn/shapetrees/capture-event',
          accessModes: ['Read', 'Create'],
          purpose: 'Append bookmarked URLs and extracted Markdown summaries.',
          required: true
        }
      ],
      provenance: {
        publisherWebId: UNDEFINEDS_PUBLISHER,
        version: '0.1.1',
        sha256: manifestSha256('capture-web-bookmarks@0.1.1'),
        digestSource: 'manifest-sha256',
        publishedAt: SEED_TIMESTAMP
      },
      spec: {
        sourceKind: 'web-bookmarks',
        targetShapeTreeUri: 'https://undefineds.cn/shapetrees/capture-event',
        targetModelClass: 'CaptureEvent',
        incrementalCursor: true,
        defaultSchedule: '0 */6 * * *',
        readerOutputs: ['markdown', 'text'],
        supportedSourceSchemes: ['https', 'http', 'file']
      },
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP
    },
    {
      id: 'ext-paddleocr-reader',
      iri: `${DISCOVERY_BASE_IRI}/catalog/ext-paddleocr-reader`,
      kind: 'extension',
      name: 'PaddleOCR Reader Extension',
      summary: 'Reviewed @undefineds.co/extensions descriptor for OCR document parsing over remote/local HTTP endpoints.',
      description: 'Aligned with undefinedsco/extensions Reader & RuntimeCapability protocol. Requires explicit owner review and SHA-256 verification before enabling; never executed blindly.',
      tags: ['extension', 'ocr', 'reader', 'paddleocr', 'reviewed'],
      verified: true,
      builtIn: true,
      trustTier: 'official',
      harnesses: ['pi', 'agy'],
      protocols: ['remote-http', 'local-http'],
      provenance: {
        publisherWebId: UNDEFINEDS_PUBLISHER,
        version: '0.1.0',
        sha256: manifestSha256('ext-paddleocr-reader@0.1.0'),
        digestSource: 'manifest-sha256',
        sourceUrl: 'https://github.com/undefinedsco/extensions',
        publishedAt: SEED_TIMESTAMP,
        requiresOwnerApproval: true
      },
      links: {
        repository: 'https://github.com/undefinedsco/extensions'
      },
      spec: {
        extensionId: 'paddleocr',
        displayName: 'PaddleOCR Reader',
        version: '0.1.0',
        sha256: manifestSha256('ext-paddleocr-reader@0.1.0'),
        requiresOwnerApproval: true,
        contributes: {
          readers: ['paddleocr'],
          sourceAccessors: ['local-file'],
          runtimeCapabilities: ['paddleocr-local-process']
        }
      },
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP
    },
    {
      id: 'ext-xpod-tasks-applet',
      iri: `${DISCOVERY_BASE_IRI}/catalog/ext-xpod-tasks-applet`,
      kind: 'extension',
      name: 'Xpod Tasks Applet Extension',
      summary: 'Reviewed Xpod Applet extension manifest declaring two-pane UI, Solid dataModels, and explicit hostCapabilities.',
      description: 'Aligned with @undefineds.co/extension-sdk ExtensionManifest. Enforces immutable version, SHA-256 provenance, and owner consent before activation.',
      tags: ['extension', 'xpod', 'applet', 'tasks', 'reviewed'],
      verified: true,
      builtIn: true,
      trustTier: 'official',
      harnesses: ['pi', 'agy'],
      accessNeeds: [
        {
          shapeTreeUri: 'https://undefineds.cn/shapetrees/symphony-task',
          accessModes: ['Read', 'Write'],
          purpose: 'Render and update task collections via podCollections capability.',
          required: true
        }
      ],
      provenance: {
        publisherWebId: UNDEFINEDS_PUBLISHER,
        version: '0.1.0',
        sha256: manifestSha256('ext-xpod-tasks-applet@0.1.0'),
        digestSource: 'manifest-sha256',
        publishedAt: SEED_TIMESTAMP,
        requiresOwnerApproval: true
      },
      spec: {
        extensionId: 'https://undefineds.cn/extensions/xpod-tasks',
        displayName: 'Xpod Tasks Applet',
        version: '0.1.0',
        sdkVersion: '0.1.0',
        sha256: manifestSha256('ext-xpod-tasks-applet@0.1.0'),
        requiresOwnerApproval: true,
        hostCapabilities: ['podCollections', 'solidNotifications'],
        dataModels: ['https://undefineds.cn/ns/symphony#Task'],
        contributes: {
          applets: ['tasks']
        }
      },
      createdAt: SEED_TIMESTAMP,
      updatedAt: SEED_TIMESTAMP
    }
  ];
}
