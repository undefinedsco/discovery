import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { handleApiRequest } from '../dist/api/server.js';
import { CatalogService } from '../dist/catalog/service.js';
import { createTestRegistry } from './helpers.mjs';

const adminApiKey = 'test-admin-key';
const adminHeaders = {
  'x-admin-key': adminApiKey
};

async function createTestHub() {
  const ctx = await createTestRegistry();
  const catalog = new CatalogService(ctx.store);
  await catalog.initialize();
  return { ...ctx, catalog };
}

test('Catalog API serves curated seed entries with filters, stats, and pagination', async () => {
  const ctx = await createTestHub();
  try {
    const statsRes = await handleApiRequest(ctx.registry, 'GET', '/api/v1/catalog/stats', {
      catalog: ctx.catalog
    });
    assert.equal(statsRes.statusCode, 200);
    assert.ok(statsRes.body.total >= 15);
    assert.ok(statsRes.body.countsByKind.human >= 1);
    assert.ok(statsRes.body.countsByKind.superagent >= 2);
    assert.ok(statsRes.body.countsByKind.schema >= 3);
    assert.ok(statsRes.body.countsByKind.skill >= 3);
    assert.ok(statsRes.body.countsByKind.mcp >= 2);
    assert.ok(statsRes.body.countsByKind.capture >= 3);
    assert.ok(statsRes.body.countsByKind.extension >= 2);

    const listRes = await handleApiRequest(ctx.registry, 'GET', '/api/v1/catalog?kind=superagent&protocol=matrix', {
      catalog: ctx.catalog
    });
    assert.equal(listRes.statusCode, 200);
    assert.ok(listRes.body.total >= 1);
    assert.ok(listRes.body.items.every(item => item.kind === 'superagent'));
    assert.match(listRes.headers?.etag ?? '', /^W\//);

    const notModified = await handleApiRequest(ctx.registry, 'GET', '/api/v1/catalog?kind=superagent&protocol=matrix', {
      catalog: ctx.catalog,
      headers: { 'if-none-match': listRes.headers?.etag }
    });
    assert.equal(notModified.statusCode, 304);

    const harnessRes = await handleApiRequest(ctx.registry, 'GET', '/api/v1/catalog?kind=skill&harness=pi', {
      catalog: ctx.catalog
    });
    assert.equal(harnessRes.statusCode, 200);
    assert.ok(harnessRes.body.items.length >= 2);

    const shapeRes = await handleApiRequest(ctx.registry, 'GET', '/api/v1/catalog?shapeTree=symphony-task', {
      catalog: ctx.catalog
    });
    assert.equal(shapeRes.statusCode, 200);
    assert.ok(shapeRes.body.items.some(item => item.id === 'schema-symphony-task'));

    const pageRes = await handleApiRequest(ctx.registry, 'GET', '/api/v1/catalog?limit=2&offset=1', {
      catalog: ctx.catalog
    });
    assert.equal(pageRes.statusCode, 200);
    assert.equal(pageRes.body.items.length, 2);
    assert.equal(pageRes.body.offset, 1);

    const detailRes = await handleApiRequest(ctx.registry, 'GET', '/api/v1/catalog/ext-paddleocr-reader', {
      catalog: ctx.catalog
    });
    assert.equal(detailRes.statusCode, 200);
    assert.equal(detailRes.body.provenance.requiresOwnerApproval, true);
    assert.ok(detailRes.body.installSnippets.xpodCli.includes('xpod extension review'));
    assert.ok(detailRes.body.installSnippets.solidTurtle.includes('disc:ReviewedExtension'));
    assert.ok(detailRes.body.installSnippets.jsonLd.includes('"@context"'));
  } finally {
    await ctx.close();
  }
});

test('Catalog API supports JSON-LD and Turtle content negotiation', async () => {
  const ctx = await createTestHub();
  try {
    const jsonLdRes = await handleApiRequest(ctx.registry, 'GET', '/api/v1/catalog?kind=schema', {
      catalog: ctx.catalog,
      headers: { accept: 'application/ld+json' }
    });
    assert.equal(jsonLdRes.statusCode, 200);
    assert.match(jsonLdRes.contentType ?? '', /application\/ld\+json/);
    const parsedLd = JSON.parse(String(jsonLdRes.rawBody));
    assert.ok(parsedLd['@context']);
    assert.equal(parsedLd['@type'], 'DiscoveryCatalog');

    const turtleRes = await handleApiRequest(ctx.registry, 'GET', '/api/v1/catalog/schema-symphony-task', {
      catalog: ctx.catalog,
      headers: { accept: 'text/turtle' }
    });
    assert.equal(turtleRes.statusCode, 200);
    assert.match(turtleRes.contentType ?? '', /text\/turtle/);
    assert.ok(String(turtleRes.rawBody).includes('@prefix disc:'));
    assert.ok(String(turtleRes.rawBody).includes('schema-symphony-task'));

    const listTurtleRes = await handleApiRequest(ctx.registry, 'GET', '/api/v1/catalog?limit=3', {
      catalog: ctx.catalog,
      headers: { accept: 'text/turtle' }
    });
    assert.equal(listTurtleRes.statusCode, 200);
    assert.ok(String(listTurtleRes.rawBody).includes('ldp:contains'));
  } finally {
    await ctx.close();
  }
});

test('Catalog POST validates provenance, blocks worker cards, and supports DELETE', async () => {
  const ctx = await createTestHub();
  try {
    await assert.rejects(
      handleApiRequest(ctx.registry, 'POST', '/api/v1/catalog', {
        catalog: ctx.catalog,
        adminApiKey,
        body: { id: 'bad' }
      }),
      error => error?.message === 'Admin authorization failed'
    );

    await assert.rejects(
      handleApiRequest(ctx.registry, 'POST', '/api/v1/catalog', {
        catalog: ctx.catalog,
        adminApiKey,
        headers: adminHeaders,
        body: {
          id: 'bad-worker',
          kind: 'worker',
          name: 'Raw worker',
          summary: 'Should be rejected',
          tags: [],
          provenance: { publisherWebId: 'https://example.org/card#me', version: '1.0.0' },
          spec: {}
        }
      }),
      error => error?.statusCode === 400
    );

    await assert.rejects(
      handleApiRequest(ctx.registry, 'POST', '/api/v1/catalog', {
        catalog: ctx.catalog,
        adminApiKey,
        headers: adminHeaders,
        body: {
          id: 'leaky-agent',
          kind: 'superagent',
          name: 'Leaky agent',
          summary: 'Has forbidden private field',
          tags: [],
          provenance: { publisherWebId: 'https://example.org/card#me', version: '1.0.0' },
          spec: {
            agentId: 'https://example.org/agent#card',
            delegatedBy: 'https://example.org/card#me',
            capabilities: ['chat'],
            protocols: ['matrix'],
            privateMemory: 'should-not-pass'
          }
        }
      }),
      error => error?.statusCode === 400
    );

    await assert.rejects(
      handleApiRequest(ctx.registry, 'POST', '/api/v1/catalog', {
        catalog: ctx.catalog,
        adminApiKey,
        headers: adminHeaders,
        body: {
          id: 'unsafe-ext',
          kind: 'extension',
          name: 'Unsafe extension',
          summary: 'Missing approval flag',
          tags: [],
          provenance: {
            publisherWebId: 'https://example.org/card#me',
            version: '1.0.0',
            sha256: createHash('sha256').update('unsafe').digest('hex'),
            requiresOwnerApproval: false
          },
          spec: {
            extensionId: 'unsafe',
            version: '1.0.0',
            sha256: createHash('sha256').update('unsafe').digest('hex'),
            requiresOwnerApproval: false
          }
        }
      }),
      error => error?.statusCode === 400
    );

    const sha = createHash('sha256').update('community-ext@1.0.0').digest('hex');
    const createRes = await handleApiRequest(ctx.registry, 'POST', '/api/v1/catalog', {
      catalog: ctx.catalog,
      adminApiKey,
      headers: adminHeaders,
      body: {
        id: 'community-sample-ext',
        kind: 'extension',
        name: 'Community Sample Extension',
        summary: 'Validated extension entry with SHA-256 and owner approval.',
        tags: ['community', 'extension'],
        harnesses: ['pi'],
        provenance: {
          publisherWebId: 'https://example.org/alice#me',
          version: '1.0.0',
          sha256: sha,
          digestSource: 'artifact-sha256',
          requiresOwnerApproval: true
        },
        spec: {
          extensionId: 'community-sample',
          version: '1.0.0',
          sha256: sha,
          requiresOwnerApproval: true,
          contributes: {
            readers: ['sample-reader']
          }
        }
      }
    });
    assert.equal(createRes.statusCode, 201);
    assert.equal(createRes.body.id, 'community-sample-ext');
    assert.equal(createRes.body.builtIn, false);

    const builtInDeleteRes = await handleApiRequest(ctx.registry, 'DELETE', '/api/v1/catalog/skill-xpod-cli', {
      catalog: ctx.catalog,
      adminApiKey,
      headers: adminHeaders
    });
    assert.equal(builtInDeleteRes.statusCode, 409);

    const deleteRes = await handleApiRequest(ctx.registry, 'DELETE', '/api/v1/catalog/community-sample-ext', {
      catalog: ctx.catalog,
      adminApiKey,
      headers: adminHeaders
    });
    assert.equal(deleteRes.statusCode, 200);
    assert.equal(deleteRes.body.status, 'deleted');
  } finally {
    await ctx.close();
  }
});

test('Static frontend serves Discovery UI and blocks traversal', async () => {
  const ctx = await createTestHub();
  try {
    const htmlRes = await handleApiRequest(ctx.registry, 'GET', '/', { catalog: ctx.catalog });
    assert.equal(htmlRes.statusCode, 200);
    assert.match(htmlRes.contentType ?? '', /text\/html/);
    assert.ok(Buffer.from(htmlRes.rawBody).toString('utf8').includes('Undefineds Solid Ecosystem'));

    const spaRes = await handleApiRequest(ctx.registry, 'GET', '/catalog/skill-xpod-cli', { catalog: ctx.catalog });
    assert.equal(spaRes.statusCode, 200);
    assert.match(spaRes.contentType ?? '', /text\/html/);

    const cssRes = await handleApiRequest(ctx.registry, 'GET', '/styles.css', { catalog: ctx.catalog });
    assert.equal(cssRes.statusCode, 200);
    assert.match(cssRes.contentType ?? '', /text\/css/);

    const jsRes = await handleApiRequest(ctx.registry, 'GET', '/app.js', { catalog: ctx.catalog });
    assert.equal(jsRes.statusCode, 200);
    assert.match(jsRes.contentType ?? '', /javascript/);

    const traversalRes = await handleApiRequest(ctx.registry, 'GET', '/%2e%2e/package.json', { catalog: ctx.catalog });
    assert.equal(traversalRes.statusCode, 404);
  } finally {
    await ctx.close();
  }
});
