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
      summary: 'Portable SKILL.md teaching AI coding harnesses how to inspect Pods, manage local Xpod runtimes, operate mesh and headless runner workflows, configure device concurrency, and manage host harness sessions (scan/sync/list/continue).',
      description: 'Works across Pi, Antigravity, Claude Code, Codex, and Cursor using zero-vendor-lock Markdown instructions covering Pod/server operations, mesh networking, headless runner execution, device concurrency limits, and host harness session scan/sync/list/continue.',
      tags: ['skill', 'xpod', 'cli', 'solid', 'pod', 'mesh', 'runner', 'device', 'sessions'],
      verified: true,
      builtIn: true,
      trustTier: 'official',
      harnesses: ['pi', 'agy', 'claude', 'codex', 'cursor'],
      provenance: {
        publisherWebId: UNDEFINEDS_PUBLISHER,
        version: '0.3.20',
        sha256: manifestSha256('skill-xpod-cli@0.3.20'),
        digestSource: 'manifest-sha256',
        sourceUrl: 'https://github.com/undefinedsco/xpod/tree/staging/plugins/xpod-cli',
        publishedAt: SEED_TIMESTAMP
      },
      links: {
        repository: 'https://github.com/undefinedsco/xpod/tree/staging/plugins/xpod-cli'
      },
      spec: {
        skillMdUrl: 'https://github.com/undefinedsco/xpod/tree/staging/plugins/xpod-cli',
        compatibleHarnesses: ['pi', 'agy', 'claude', 'codex', 'cursor'],
        version: '0.3.20',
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
        sourceUrl: 'https://github.com/undefinedsco/linx',
        publishedAt: SEED_TIMESTAMP
      },
      links: {
        repository: 'https://github.com/undefinedsco/linx'
      },
      spec: {
        skillMdUrl: 'https://github.com/undefinedsco/linx',
        compatibleHarnesses: ['pi', 'agy', 'claude', 'codex', 'cursor'],
        version: '0.1.5',
        category: 'orchestration'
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
        sourceUrl: 'https://github.com/undefinedsco/xpod/tree/staging/packages/tasks',
        publishedAt: SEED_TIMESTAMP,
        requiresOwnerApproval: true
      },
      links: {
        repository: 'https://github.com/undefinedsco/xpod/tree/staging/packages/tasks'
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
