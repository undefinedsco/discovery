import test from 'node:test';
import assert from 'node:assert/strict';
import { handleApiRequest } from '../dist/api/server.js';
import { assertSafePublicUrl, isBlockedIp, resolveSolidProfile, SsrfBlockedError } from '../dist/catalog/resolver.js';
import { createTestRegistry } from './helpers.mjs';

test('isBlockedIp blocks loopback, private, link-local, metadata, and mapped IPv6 addresses', () => {
  assert.equal(isBlockedIp('127.0.0.1'), true);
  assert.equal(isBlockedIp('10.2.3.4'), true);
  assert.equal(isBlockedIp('172.16.0.1'), true);
  assert.equal(isBlockedIp('192.168.1.10'), true);
  assert.equal(isBlockedIp('169.254.169.254'), true);
  assert.equal(isBlockedIp('100.64.0.1'), true);
  assert.equal(isBlockedIp('::1'), true);
  assert.equal(isBlockedIp('fe80::1'), true);
  assert.equal(isBlockedIp('fc00::1'), true);
  assert.equal(isBlockedIp('::ffff:127.0.0.1'), true);
  assert.equal(isBlockedIp('::ffff:169.254.169.254'), true);
  assert.equal(isBlockedIp('93.184.216.34'), false);
  assert.equal(isBlockedIp('2606:2800:220:1:248:1893:25c8:1946'), false);
});

test('assertSafePublicUrl blocks disallowed schemes, local hosts, and private DNS targets', async () => {
  await assert.rejects(() => assertSafePublicUrl('file:///etc/passwd'), SsrfBlockedError);
  await assert.rejects(() => assertSafePublicUrl('http://localhost:3000/profile/card#me'), SsrfBlockedError);
  await assert.rejects(() => assertSafePublicUrl('http://127.0.0.1:3000/'), SsrfBlockedError);
  await assert.rejects(() => assertSafePublicUrl('http://user:pass@example.org/'), SsrfBlockedError);
  await assert.rejects(() => assertSafePublicUrl('http://metadata.google.internal/computeMetadata/v1/'), SsrfBlockedError);
  await assert.rejects(
    () => assertSafePublicUrl('https://rebind.example.org/profile#me', async () => [{ address: '10.0.0.5', family: 4 }]),
    SsrfBlockedError
  );
});

test('resolveSolidProfile parses Turtle WebID, storage description, and flags privateTypeIndex without fetching it', async () => {
  const turtleProfile = `
    @prefix foaf: <http://xmlns.com/foaf/0.1/> .
    @prefix pim: <http://www.w3.org/ns/pim/space#> .
    @prefix solid: <http://www.w3.org/ns/solid/terms#> .
    @prefix ldp: <http://www.w3.org/ns/ldp#> .
    @prefix interop: <http://www.w3.org/ns/solid/interop#> .
    @prefix disc: <https://discovery.undefineds.cn/ns#> .

    <#me>
      foaf:name "Alice" ;
      pim:storage <https://pod.example.org/alice/> ;
      solid:oidcIssuer <https://id.example.org> ;
      ldp:inbox <https://pod.example.org/alice/inbox/> ;
      solid:publicTypeIndex <https://pod.example.org/alice/settings/publicTypeIndex.ttl> ;
      solid:privateTypeIndex <https://pod.example.org/alice/settings/privateTypeIndex.ttl> ;
      interop:hasRegistrySet <https://pod.example.org/alice/registries/> ;
      disc:agentCard <https://pod.example.org/alice/agents/superagent#card> .
  `;

  const requestedUrls = [];
  const result = await resolveSolidProfile('https://pod.example.org/alice/profile/card#me', {
    lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
    fetchFn: async (url) => {
      const u = String(url);
      requestedUrls.push(u);
      if (u.endsWith('/.well-known/solid')) {
        return new Response('<> dcterms:title "Alice Solid Pod" .', {
          status: 200,
          headers: { 'content-type': 'text/turtle' }
        });
      }
      return new Response(turtleProfile, {
        status: 200,
        headers: { 'content-type': 'text/turtle' }
      });
    }
  });

  assert.equal(result.name, 'Alice');
  assert.deepEqual(result.storage, ['https://pod.example.org/alice/']);
  assert.deepEqual(result.oidcIssuer, ['https://id.example.org/']);
  assert.deepEqual(result.inbox, ['https://pod.example.org/alice/inbox/']);
  assert.deepEqual(result.publicTypeIndex, ['https://pod.example.org/alice/settings/publicTypeIndex.ttl']);
  assert.deepEqual(result.privateTypeIndex, ['https://pod.example.org/alice/settings/privateTypeIndex.ttl']);
  assert.deepEqual(result.registrySet, ['https://pod.example.org/alice/registries/']);
  assert.equal(result.agentCards.length, 1);
  assert.equal(result.storageDescription?.available, true);
  assert.equal(result.storageDescription?.title, 'Alice Solid Pod');
  assert.ok(!requestedUrls.some(url => url.includes('privateTypeIndex')));
  assert.ok(result.warnings.some(msg => msg.includes('privateTypeIndex')));
});

test('resolveSolidProfile blocks SSRF redirects to loopback targets', async () => {
  await assert.rejects(
    () => resolveSolidProfile('https://public.example.org/start', {
      lookupFn: async hostname => {
        if (hostname === 'public.example.org') {
          return [{ address: '93.184.216.34', family: 4 }];
        }
        return [{ address: '127.0.0.1', family: 4 }];
      },
      fetchFn: async () => new Response(null, {
        status: 302,
        headers: { location: 'http://127.0.0.1:3000/secret' }
      })
    }),
    SsrfBlockedError
  );
});

test('POST /api/v1/resolve maps SSRF block to HTTP 403 and parses valid profiles', async () => {
  const ctx = await createTestRegistry();
  try {
    await assert.rejects(
      handleApiRequest(ctx.registry, 'POST', '/api/v1/resolve', {
        body: { url: 'http://127.0.0.1:3000/profile/card#me' }
      }),
      error => error?.statusCode === 403
    );

    const res = await handleApiRequest(ctx.registry, 'POST', '/api/v1/resolve', {
      body: { url: 'https://pod.example.org/profile.jsonld' },
      resolveOptions: {
        lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
        fetchFn: async (url) => {
          if (String(url).endsWith('/.well-known/solid')) {
            return new Response('not found', { status: 404 });
          }
          return new Response(JSON.stringify({
            '@id': 'https://pod.example.org/profile#me',
            name: 'Bob',
            'pim:storage': 'https://pod.example.org/',
            'solid:oidcIssuer': 'https://id.example.org'
          }), {
            status: 200,
            headers: { 'content-type': 'application/ld+json' }
          });
        }
      }
    });
    assert.equal(res.statusCode, 200);
    assert.equal(res.body.name, 'Bob');
    assert.equal(res.body.webId, 'https://pod.example.org/profile#me');
  } finally {
    await ctx.close();
  }
});
