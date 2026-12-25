type CatalogKind = 'human' | 'superagent' | 'schema' | 'skill' | 'mcp' | 'capture' | 'extension';

interface AccessNeed {
  shapeTreeUri: string;
  accessModes: string[];
  purpose: string;
  required: boolean;
}

interface LensHint {
  titleField: string;
  timeField?: string;
  summaryField?: string;
  groupBy?: string;
  icon?: string;
}

interface CatalogProvenance {
  publisherWebId: string;
  version: string;
  sha256?: string;
  digestSource?: 'artifact-sha256' | 'manifest-sha256';
  sourceUrl?: string;
  publishedAt: string;
  requiresOwnerApproval?: boolean;
}

interface CatalogEntry {
  id: string;
  iri: string;
  kind: CatalogKind;
  name: string;
  summary: string;
  description?: string;
  tags: string[];
  verified: boolean;
  builtIn: boolean;
  trustTier: 'official' | 'verified' | 'community';
  provenance: CatalogProvenance;
  accessNeeds?: AccessNeed[];
  lens?: LensHint;
  protocols?: string[];
  harnesses?: string[];
  shapeTreeUri?: string;
  links?: {
    homepage?: string;
    repository?: string;
    docs?: string;
  };
  spec: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}

interface CatalogEntryDetail extends CatalogEntry {
  installSnippets: {
    xpodCli: string;
    solidTurtle: string;
    jsonLd: string;
    curl: string;
  };
}

interface CatalogStats {
  total: number;
  verifiedCount: number;
  builtInCount: number;
  countsByKind: Record<CatalogKind, number>;
}

interface ResolveResult {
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
  agentCards: Array<{
    id?: string;
    name?: string;
    url?: string;
    delegatedBy?: string;
    protocols: string[];
    capabilities: string[];
  }>;
  fetchedUrls: string[];
  warnings: string[];
}

interface ModelRecord {
  providerId: string;
  modelId: string;
  name: string;
  family: string;
  status: string;
  contextWindow?: number;
  capabilities: string[];
}

const KIND_TABS: Array<{ id: 'all' | CatalogKind; label: string }> = [
  { id: 'all', label: '全部' },
  { id: 'human', label: '用户 WebID' },
  { id: 'superagent', label: 'SuperAgent' },
  { id: 'schema', label: 'Schema & Shape' },
  { id: 'skill', label: 'Skills' },
  { id: 'mcp', label: 'MCP & 权限' },
  { id: 'capture', label: '采集插件' },
  { id: 'extension', label: '已审核扩展' }
];

const KIND_LABELS: Record<CatalogKind, string> = {
  human: '用户 WebID',
  superagent: 'SuperAgent',
  schema: 'Schema & Shape',
  skill: 'Skill',
  mcp: 'MCP',
  capture: '采集插件',
  extension: '已审核扩展'
};

interface AppState {
  view: 'catalog' | 'inspector' | 'models';
  kind: 'all' | CatalogKind;
  q: string;
  verifiedOnly: boolean;
  stats: CatalogStats | null;
  items: CatalogEntry[];
  activeDetail: CatalogEntryDetail | null;
  activeSnippet: 'xpodCli' | 'solidTurtle' | 'jsonLd' | 'curl';
  modelsLoaded: boolean;
  models: ModelRecord[];
  modelsQuery: string;
}

const state: AppState = {
  view: 'catalog',
  kind: 'all',
  q: '',
  verifiedOnly: false,
  stats: null,
  items: [],
  activeDetail: null,
  activeSnippet: 'xpodCli',
  modelsLoaded: false,
  models: [],
  modelsQuery: ''
};

let searchDebounce: number | undefined;
let toastTimer: number | undefined;
let lastFocusedElement: HTMLElement | null = null;

function el<T extends Element = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) {
    throw new Error(`Missing element #${id}`);
  }
  return node as unknown as T;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/"/gu, '&quot;')
    .replace(/'/gu, '&#39;');
}

function shortPublisher(webId: string): string {
  try {
    const parsed = new URL(webId);
    return parsed.hostname + (parsed.hash ? parsed.hash : '');
  } catch {
    return webId;
  }
}

function safeExternalHref(url: string | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function showToast(message: string): void {
  const toast = el<HTMLElement>('toast');
  toast.textContent = message;
  toast.classList.remove('hidden');
  window.clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => {
    toast.classList.add('hidden');
  }, 2200);
}

async function copyText(text: string, label = '已复制到剪贴板'): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
    showToast(label);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand('copy');
    document.body.removeChild(area);
    showToast(label);
  }
}

function applyTheme(mode: 'light' | 'dark'): void {
  document.documentElement.classList.toggle('dark', mode === 'dark');
  try {
    localStorage.setItem('discovery-theme', mode);
  } catch {
    // Ignore storage errors
  }
  const icon = el<SVGElement>('theme-icon');
  icon.innerHTML = mode === 'dark'
    ? '<path d="M21 12.79A9 9 0 1 1 11.21 3a7 7 0 0 0 9.79 9.79z"></path>'
    : '<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"></path>';
}

function initTheme(): void {
  let saved: string | null = null;
  try {
    saved = localStorage.getItem('discovery-theme');
  } catch {
    saved = null;
  }
  if (saved === 'dark' || saved === 'light') {
    applyTheme(saved);
    return;
  }
  const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches;
  applyTheme(prefersDark ? 'dark' : 'light');
}

function switchView(view: AppState['view'], updateHistory = true): void {
  state.view = view;
  el('view-catalog').classList.toggle('hidden', view !== 'catalog');
  el('view-inspector').classList.toggle('hidden', view !== 'inspector');
  el('view-models').classList.toggle('hidden', view !== 'models');

  document.querySelectorAll<HTMLButtonElement>('.nav-btn').forEach(btn => {
    btn.classList.toggle('is-active', btn.dataset.view === view);
  });

  if (updateHistory) {
    const targetPath = view === 'inspector' ? '/inspector' : view === 'models' ? '/models-ui' : '/';
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  }

  if (view === 'models' && !state.modelsLoaded) {
    void loadModels();
  }
}

function renderTrustBadge(entry: CatalogEntry): string {
  if (entry.trustTier === 'official') {
    return '<span class="badge badge-official">官方</span>';
  }
  if (entry.verified) {
    return '<span class="badge badge-verified">已验证</span>';
  }
  return '<span class="badge badge-community">社区</span>';
}

function renderKindTabs(): void {
  const container = el('kind-tabs');
  container.innerHTML = KIND_TABS.map(tab => {
    const count = tab.id === 'all'
      ? state.stats?.total
      : state.stats?.countsByKind[tab.id];
    const active = state.kind === tab.id ? ' is-active' : '';
    const countMarkup = count === undefined ? '' : `<span class="tab-count">${count}</span>`;
    return `<button type="button" role="tab" aria-selected="${state.kind === tab.id}" class="tab-btn${active}" data-kind="${tab.id}">${escapeHtml(tab.label)}${countMarkup}</button>`;
  }).join('');

  container.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      state.kind = (btn.dataset.kind as AppState['kind']) ?? 'all';
      renderKindTabs();
      void loadCatalog();
    });
  });
}

function renderCatalog(): void {
  const grid = el('catalog-grid');
  const empty = el('catalog-empty');
  const meta = el('catalog-meta');
  const exportLink = el<HTMLAnchorElement>('export-json');

  const query = buildCatalogSearchParams();
  exportLink.href = `/api/v1/catalog${query ? `?${query}` : ''}`;

  meta.textContent = state.items.length > 0
    ? `显示 ${state.items.length} 个条目${state.q ? ` · 关键词 “${state.q}”` : ''}`
    : '';

  if (state.items.length === 0) {
    grid.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');
  grid.innerHTML = state.items.map(entry => {
    const chips: string[] = [];
    for (const p of (entry.protocols ?? []).slice(0, 2)) {
      chips.push(`<span class="badge badge-protocol">${escapeHtml(p)}</span>`);
    }
    for (const h of (entry.harnesses ?? []).slice(0, 3)) {
      chips.push(`<span class="badge badge-kind">${escapeHtml(h)}</span>`);
    }

    const approvalBadge = entry.provenance.requiresOwnerApproval
      ? '<span class="badge badge-warn">需审批</span>'
      : '';

    const digestBadge = entry.provenance.sha256
      ? `<span class="digest-pill" title="SHA-256: ${escapeHtml(entry.provenance.sha256)}">sha256:${escapeHtml(entry.provenance.sha256.slice(0, 8))}</span>`
      : `<span class="digest-pill">v${escapeHtml(entry.provenance.version)}</span>`;

    return `
      <button type="button" class="entry-card" data-entry-id="${escapeHtml(entry.id)}">
        <div class="card-top">
          <div class="badge-row">
            <span class="badge badge-kind">${escapeHtml(KIND_LABELS[entry.kind])}</span>
            ${renderTrustBadge(entry)}
            ${approvalBadge}
          </div>
        </div>
        <h3 class="card-title">${escapeHtml(entry.name)}</h3>
        <p class="card-summary">${escapeHtml(entry.summary)}</p>
        ${chips.length > 0 ? `<div class="card-chips">${chips.join('')}</div>` : ''}
        <div class="card-footer">
          <span class="publisher-text" title="${escapeHtml(entry.provenance.publisherWebId)}">${escapeHtml(shortPublisher(entry.provenance.publisherWebId))}</span>
          ${digestBadge}
        </div>
      </button>
    `;
  }).join('');

  grid.querySelectorAll<HTMLButtonElement>('.entry-card').forEach(card => {
    card.addEventListener('click', () => {
      const id = card.dataset.entryId;
      if (id) {
        lastFocusedElement = card;
        void openEntryDetail(id, true);
      }
    });
  });
}

function buildCatalogSearchParams(): string {
  const params = new URLSearchParams();
  if (state.kind !== 'all') params.set('kind', state.kind);
  if (state.q.trim()) params.set('q', state.q.trim());
  if (state.verifiedOnly) params.set('verifiedOnly', 'true');
  return params.toString();
}

async function loadStats(): Promise<void> {
  const res = await fetch('/api/v1/catalog/stats');
  if (!res.ok) return;
  const stats = await res.json() as CatalogStats;
  state.stats = stats;
  el('stat-total').textContent = String(stats.total);
  el('stat-verified').textContent = String(stats.verifiedCount);
  renderKindTabs();
}

async function loadCatalog(): Promise<void> {
  const query = buildCatalogSearchParams();
  const res = await fetch(`/api/v1/catalog${query ? `?${query}` : ''}`);
  if (!res.ok) {
    el('catalog-meta').textContent = '加载目录失败，请稍后重试。';
    return;
  }
  const data = await res.json() as { items: CatalogEntry[] };
  state.items = data.items;
  renderCatalog();
}

async function openEntryDetail(id: string, updateHistory = false): Promise<void> {
  const res = await fetch(`/api/v1/catalog/${encodeURIComponent(id)}`);
  if (!res.ok) {
    showToast('未找到该条目');
    return;
  }
  const detail = await res.json() as CatalogEntryDetail;
  state.activeDetail = detail;
  state.activeSnippet = 'xpodCli';
  renderDrawer();

  el('drawer-backdrop').classList.remove('hidden');
  el('detail-drawer').classList.remove('hidden');
  document.body.style.overflow = 'hidden';
  el('drawer-close').focus();

  if (updateHistory) {
    window.history.pushState({}, '', `/catalog/${encodeURIComponent(id)}`);
  }
}

function closeDrawer(updateHistory = true): void {
  el('drawer-backdrop').classList.add('hidden');
  el('detail-drawer').classList.add('hidden');
  document.body.style.overflow = '';
  state.activeDetail = null;

  if (updateHistory && window.location.pathname.startsWith('/catalog/')) {
    window.history.pushState({}, '', '/');
  }
  lastFocusedElement?.focus();
}

function renderKvRow(label: string, value: string, isUrl = false): string {
  const href = isUrl ? safeExternalHref(value) : null;
  const valMarkup = href
    ? `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(value)}</a>`
    : escapeHtml(value);
  return `<div class="kv-row"><dt class="kv-key">${escapeHtml(label)}</dt><dd class="kv-val">${valMarkup}</dd></div>`;
}

function renderDrawer(): void {
  const entry = state.activeDetail;
  if (!entry) return;

  el('drawer-title').textContent = entry.name;
  el('drawer-badges').innerHTML = [
    `<span class="badge badge-kind">${escapeHtml(KIND_LABELS[entry.kind])}</span>`,
    renderTrustBadge(entry),
    entry.builtIn ? '<span class="badge badge-kind">Built-in</span>' : '',
    entry.provenance.requiresOwnerApproval ? '<span class="badge badge-warn">需所有者审批</span>' : ''
  ].filter(Boolean).join('');

  const sections: string[] = [];

  if (entry.provenance.requiresOwnerApproval) {
    sections.push(`
      <div class="alert alert-warn">
        <strong>安全提示：</strong>此扩展声明了 <code>requiresOwnerApproval: true</code>，绝不会盲目远程执行。请在启用前核对发布者 WebID、版本与 SHA-256 摘要。
      </div>
    `);
  }

  sections.push(`<p class="drawer-desc">${escapeHtml(entry.description ?? entry.summary)}</p>`);

  const metaRows: string[] = [
    renderKvRow('ID', entry.id),
    renderKvRow('IRI', entry.iri, true),
    renderKvRow('发布者 WebID', entry.provenance.publisherWebId, true),
    renderKvRow('版本', entry.provenance.version)
  ];
  if (entry.provenance.sha256) {
    const srcNote = entry.provenance.digestSource === 'manifest-sha256' ? ' (manifest-sha256)' : '';
    metaRows.push(renderKvRow('SHA-256', `${entry.provenance.sha256}${srcNote}`));
  }
  if (entry.shapeTreeUri) {
    metaRows.push(renderKvRow('ShapeTree URI', entry.shapeTreeUri, true));
  }
  if (entry.protocols?.length) {
    metaRows.push(renderKvRow('支持协议', entry.protocols.join(', ')));
  }
  if (entry.harnesses?.length) {
    metaRows.push(renderKvRow('兼容 Harness', entry.harnesses.join(', ')));
  }

  sections.push(`
    <div class="drawer-section">
      <h3>元数据与来源验证</h3>
      <dl class="kv-list">${metaRows.join('')}</dl>
    </div>
  `);

  if (entry.lens) {
    const lensRows = [
      renderKvRow('titleField', entry.lens.titleField),
      entry.lens.timeField ? renderKvRow('timeField', entry.lens.timeField) : '',
      entry.lens.summaryField ? renderKvRow('summaryField', entry.lens.summaryField) : '',
      entry.lens.groupBy ? renderKvRow('groupBy', entry.lens.groupBy) : ''
    ].filter(Boolean).join('');
    sections.push(`
      <div class="drawer-section">
        <h3>Lens 视图提示</h3>
        <dl class="kv-list">${lensRows}</dl>
      </div>
    `);
  }

  if (entry.accessNeeds && entry.accessNeeds.length > 0) {
    const rows = entry.accessNeeds.map(need => `
      <tr>
        <td class="mono">${escapeHtml(need.shapeTreeUri)}</td>
        <td class="mono">${escapeHtml(need.accessModes.join(', '))}</td>
        <td>${escapeHtml(need.purpose)}</td>
        <td>${need.required ? '必需' : '可选'}</td>
      </tr>
    `).join('');
    sections.push(`
      <div class="drawer-section">
        <h3>SAI AccessNeeds 权限清单</h3>
        <div style="overflow-x:auto">
          <table class="data-table">
            <thead><tr><th>ShapeTree</th><th>权限</th><th>用途</th><th>级别</th></tr></thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>
    `);
  }

  const specEntries = Object.entries(entry.spec).map(([key, value]) => {
    const formatted = typeof value === 'string' ? value : JSON.stringify(value);
    return renderKvRow(key, formatted, typeof value === 'string' && value.startsWith('http'));
  }).join('');
  sections.push(`
    <div class="drawer-section">
      <h3>协议声明 (spec)</h3>
      <dl class="kv-list">${specEntries}</dl>
    </div>
  `);

  const snippetLabels: Array<[AppState['activeSnippet'], string]> = [
    ['xpodCli', 'xpod CLI'],
    ['solidTurtle', 'Turtle'],
    ['jsonLd', 'JSON-LD'],
    ['curl', 'cURL']
  ];
  const snippetCode = entry.installSnippets[state.activeSnippet];
  sections.push(`
    <div class="drawer-section">
      <h3>接入与安装片段</h3>
      <div class="snippet-tabs">
        <div class="snippet-tab-group">
          ${snippetLabels.map(([key, label]) => `
            <button type="button" class="snippet-tab${state.activeSnippet === key ? ' is-active' : ''}" data-snippet="${key}">${escapeHtml(label)}</button>
          `).join('')}
        </div>
        <button type="button" class="btn btn-secondary" id="copy-snippet-btn" style="height:28px;padding:0 10px;font-size:12px;">复制</button>
      </div>
      <pre class="code-block"><code>${escapeHtml(snippetCode)}</code></pre>
    </div>
  `);

  const body = el('drawer-body');
  body.innerHTML = sections.join('');

  body.querySelectorAll<HTMLButtonElement>('.snippet-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      state.activeSnippet = (tab.dataset.snippet as AppState['activeSnippet']) ?? 'xpodCli';
      renderDrawer();
    });
  });

  body.querySelector<HTMLButtonElement>('#copy-snippet-btn')?.addEventListener('click', () => {
    void copyText(entry.installSnippets[state.activeSnippet]);
  });
}

async function handleInspectSubmit(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  const input = el<HTMLInputElement>('inspector-url');
  const submit = el<HTMLButtonElement>('inspector-submit');
  const errBox = el('inspector-error');
  const resultBox = el('inspector-result');
  const targetUrl = input.value.trim();

  if (!targetUrl) return;

  errBox.classList.add('hidden');
  resultBox.classList.add('hidden');
  submit.disabled = true;
  submit.textContent = '解析中…';

  try {
    const res = await fetch('/api/v1/resolve', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url: targetUrl })
    });
    const payload = await res.json() as ResolveResult & { error?: string };
    if (!res.ok) {
      errBox.textContent = payload.error ?? `解析失败（HTTP ${res.status}）`;
      errBox.classList.remove('hidden');
      return;
    }

    renderInspectorResult(payload);
    resultBox.classList.remove('hidden');
  } catch (error) {
    errBox.textContent = error instanceof Error ? error.message : '网络请求失败';
    errBox.classList.remove('hidden');
  } finally {
    submit.disabled = false;
    submit.textContent = '解析检查';
  }
}

function renderInspectorResult(result: ResolveResult): void {
  const container = el('inspector-result');
  const renderList = (values: string[] | undefined) => {
    if (!values || values.length === 0) return '—';
    return values.map(v => {
      const href = safeExternalHref(v);
      return href
        ? `<div><a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(v)}</a></div>`
        : `<div>${escapeHtml(v)}</div>`;
    }).join('');
  };

  const warningsHtml = result.warnings.length > 0
    ? `<div class="alert alert-warn">${result.warnings.map(w => `<div>${escapeHtml(w)}</div>`).join('')}</div>`
    : '';

  const agentCardsHtml = result.agentCards.length > 0
    ? result.agentCards.map(card => `
        <div class="kv-row">
          <dt class="kv-key">${escapeHtml(card.name ?? 'Agent Card')}</dt>
          <dd class="kv-val">${escapeHtml(card.url ?? card.id ?? '—')}</dd>
        </div>
      `).join('')
    : '<p style="margin:0;color:hsl(var(--muted-foreground));font-size:12.5px;">未在该 Profile 中发现公开关联的 Agent Card。</p>';

  container.innerHTML = `
    ${warningsHtml}
    <div class="inspector-grid">
      <div class="panel">
        <h3>身份信息</h3>
        <dl class="kv-list">
          ${renderKvRow('WebID', result.webId ?? '—', Boolean(result.webId))}
          ${renderKvRow('名称', result.name ?? '—')}
          ${renderKvRow('最终地址', result.resolvedUrl, true)}
          ${renderKvRow('Content-Type', result.contentType)}
        </dl>
      </div>

      <div class="panel">
        <h3>Pod 与 Solid 端点</h3>
        <dl class="kv-list">
          <div class="kv-row"><dt class="kv-key">pim:storage</dt><dd class="kv-val">${renderList(result.storage)}</dd></div>
          <div class="kv-row"><dt class="kv-key">solid:oidcIssuer</dt><dd class="kv-val">${renderList(result.oidcIssuer)}</dd></div>
          <div class="kv-row"><dt class="kv-key">ldp:inbox</dt><dd class="kv-val">${renderList(result.inbox)}</dd></div>
          <div class="kv-row"><dt class="kv-key">publicTypeIndex</dt><dd class="kv-val">${renderList(result.publicTypeIndex)}</dd></div>
          <div class="kv-row"><dt class="kv-key">privateTypeIndex</dt><dd class="kv-val">${result.privateTypeIndex?.length ? '已声明（指针未抓取）' : '—'}</dd></div>
          <div class="kv-row"><dt class="kv-key">interop:registrySet</dt><dd class="kv-val">${renderList(result.registrySet)}</dd></div>
        </dl>
      </div>

      <div class="panel">
        <h3>Storage Description</h3>
        <dl class="kv-list">
          ${renderKvRow('地址', result.storageDescription?.url ?? '—', Boolean(result.storageDescription?.url))}
          ${renderKvRow('可用状态', result.storageDescription?.available ? '可访问' : '不可访问 / 未声明')}
          ${result.storageDescription?.title ? renderKvRow('标题', result.storageDescription.title) : ''}
        </dl>
      </div>

      <div class="panel">
        <h3>关联 Agent Cards</h3>
        <dl class="kv-list">${agentCardsHtml}</dl>
      </div>

      <div class="panel panel-full">
        <h3>已请求 URL 审计</h3>
        <div class="kv-val">${result.fetchedUrls.map(u => `<div>${escapeHtml(u)}</div>`).join('') || '—'}</div>
      </div>
    </div>
  `;
}

async function loadModels(): Promise<void> {
  const [statsRes, modelsRes] = await Promise.all([
    fetch('/stats'),
    fetch('/models')
  ]);
  if (statsRes.ok) {
    const stats = await statsRes.json() as { providerCount: number; modelCount: number };
    el('model-provider-count').textContent = String(stats.providerCount);
    el('model-count').textContent = String(stats.modelCount);
  }
  if (modelsRes.ok) {
    state.models = await modelsRes.json() as ModelRecord[];
    state.modelsLoaded = true;
    renderModels();
  }
}

function renderModels(): void {
  const wrap = el('models-list');
  const q = state.modelsQuery.trim().toLowerCase();
  const filtered = state.models.filter(m => {
    if (!q) return true;
    return (
      m.providerId.toLowerCase().includes(q) ||
      m.modelId.toLowerCase().includes(q) ||
      m.name.toLowerCase().includes(q)
    );
  }).slice(0, 100);

  if (filtered.length === 0) {
    wrap.innerHTML = '<div style="padding:28px;text-align:center;color:hsl(var(--muted-foreground));font-size:13px;">当前没有已同步的 LLM 模型数据（可通过 <code>POST /admin/sync/openrouter</code> 同步）。</div>';
    return;
  }

  const rows = filtered.map(m => `
    <tr>
      <td class="mono">${escapeHtml(m.providerId)}</td>
      <td class="mono">${escapeHtml(m.modelId)}</td>
      <td>${escapeHtml(m.name)}</td>
      <td class="mono">${m.contextWindow ? m.contextWindow.toLocaleString() : '—'}</td>
      <td>${escapeHtml(m.capabilities.slice(0, 4).join(', ') || '—')}</td>
    </tr>
  `).join('');

  wrap.innerHTML = `
    <table class="data-table">
      <thead><tr><th>Provider</th><th>Model ID</th><th>名称</th><th>Context</th><th>能力</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
  `;
}

function syncRouteFromLocation(): void {
  const path = window.location.pathname;
  if (path === '/inspector') {
    switchView('inspector', false);
    closeDrawer(false);
    return;
  }
  if (path === '/models-ui') {
    switchView('models', false);
    closeDrawer(false);
    return;
  }
  switchView('catalog', false);
  if (path.startsWith('/catalog/')) {
    const id = decodeURIComponent(path.slice('/catalog/'.length));
    if (id) {
      void openEntryDetail(id, false);
    }
  } else {
    closeDrawer(false);
  }
}

function bootstrap(): void {
  initTheme();

  el('theme-toggle').addEventListener('click', () => {
    const isDark = document.documentElement.classList.contains('dark');
    applyTheme(isDark ? 'light' : 'dark');
  });

  el('brand-link').addEventListener('click', event => {
    event.preventDefault();
    closeDrawer(false);
    switchView('catalog', true);
  });

  document.querySelectorAll<HTMLButtonElement>('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = (btn.dataset.view as AppState['view']) ?? 'catalog';
      switchView(target, true);
    });
  });

  const searchInput = el<HTMLInputElement>('catalog-search');
  searchInput.addEventListener('input', () => {
    state.q = searchInput.value;
    window.clearTimeout(searchDebounce);
    searchDebounce = window.setTimeout(() => void loadCatalog(), 140);
  });

  const verifiedCheckbox = el<HTMLInputElement>('filter-verified');
  verifiedCheckbox.addEventListener('change', () => {
    state.verifiedOnly = verifiedCheckbox.checked;
    void loadCatalog();
  });

  el('reset-filters-btn').addEventListener('click', () => {
    state.kind = 'all';
    state.q = '';
    state.verifiedOnly = false;
    searchInput.value = '';
    verifiedCheckbox.checked = false;
    renderKindTabs();
    void loadCatalog();
  });

  el('inspector-form').addEventListener('submit', event => {
    void handleInspectSubmit(event as SubmitEvent);
  });

  const modelsSearch = el<HTMLInputElement>('models-search');
  modelsSearch.addEventListener('input', () => {
    state.modelsQuery = modelsSearch.value;
    renderModels();
  });

  el('drawer-close').addEventListener('click', () => closeDrawer(true));
  el('drawer-backdrop').addEventListener('click', () => closeDrawer(true));

  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && state.activeDetail) {
      closeDrawer(true);
    } else if (
      event.key === '/' &&
      state.view === 'catalog' &&
      document.activeElement?.tagName !== 'INPUT' &&
      document.activeElement?.tagName !== 'TEXTAREA'
    ) {
      event.preventDefault();
      searchInput.focus();
    }
  });

  window.addEventListener('popstate', () => syncRouteFromLocation());

  renderKindTabs();
  void Promise.all([loadStats(), loadCatalog()]).then(() => syncRouteFromLocation());
}

bootstrap();
