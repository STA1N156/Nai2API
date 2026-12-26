import { enhanceSelects, refreshSelect } from './select-ui.js';

const numberFormat = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 });
const state = {
  view: 'overview',
  imageRequestSequence: 0,
  adminToken: localStorage.getItem('nai.adminToken') || '',
  selectedUsers: new Set(),
  selectedAccounts: new Set(),
  testingAccounts: new Set(),
  refreshingAccounts: new Set(),
  refreshingQuotas: false,
  selectedUsageDate: '',
  chartScrollSyncing: false,
  chartDrag: null,
  accountMonitorExpanded: false,
  userMonitorExpanded: false,
  requestLogExpanded: false,
  errorLogExpanded: false,
  summary: null,
  summaryRequestSequence: 0,
  refreshingSummary: false,
  userTotal: 0,
  userMatched: 0,
  userRequestSequence: 0,
  images: [],
  imageTotal: 0,
  imagePage: 1,
  imagePageSize: 1,
  imageMatched: 0,
  jobPage: 1,
  promptApiConfigLoaded: false,
  toastTimer: null
};

const jobPageSize = 10;
const userRenderLimit = 500;
const accountQuotaTimeoutMs = 15_000;
const adminAutoRefreshIntervalMs = 5 * 60 * 1000;

const ids = [
  'loginPanel', 'viewTitle', 'lastUpdate', 'recentJobs', 'accountTotal', 'cacheLimit',
  'dashboard',
  'adminToken',
  'enterAdminBtn',
  'refreshBtn',
  'metricGenerated1m',
  'metricSpeed1h',
  'metricCredits',
  'metricAccounts',
  'metricImages',
  'usageChartSummary',
  'clearLogsBtn',
  'usageDateSelect',
  'usageChart',
  'accountMonitorPanel',
  'accountMonitorToggle',
  'accountMonitorBody',
  'userMonitorPanel',
  'userMonitorToggle',
  'userMonitorBody',
  'requestLogPanel',
  'requestLogToggle',
  'requestLogBody',
  'errorLogPanel',
  'errorLogToggle',
  'errorLogBody',
  'userCount',
  'userCredits',
  'userNote',
  'createUsersBtn',
  'newUsersOutput',
  'maxCacheImages',
  'saveSettingsBtn',
  'promptApiStatus',
  'promptApiBaseUrl',
  'promptApiKey',
  'promptApiModel',
  'fetchPromptApiModelsBtn',
  'savePromptApiBtn',
  'accountName',
  'accountToken',
  'accountProxy',
  'addAccountBtn',
  'exportAccountsBtn',
  'accountImportText',
  'importAccountsBtn',
  'replaceAccountsBtn',
  'accountProxyImportText',
  'applyAccountProxiesBtn',
  'exportPackageBtn',
  'packageFile',
  'packageImportText',
  'importPackageMergeBtn',
  'importPackageReplaceBtn',
  'accountCount',
  'userCountText',
  'jobCountText',
  'imageCountText',
  'selectAllAccounts',
  'enableAccountsBtn',
  'disableAccountsBtn',
  'refreshAccountQuotaBtn',
  'resetAccountStatsBtn',
  'deleteAccountsBtn',
  'userSearch',
  'selectAllUsers',
  'balanceAdjustValue',
  'setBalanceBtn',
  'addBalanceBtn',
  'deleteZeroBalanceUsersBtn',
  'deleteUsersBtn',
  'imageSearch',
  'imageTier',
  'imageModel',
  'imageRows',
  'refreshImagesBtn',
  'clearImagesBtn',
  'jobPrevBtn',
  'jobNextBtn',
  'jobPageText',
  'errorLogCount',
  'errorLogList',
  'imagePrevBtn',
  'imageNextBtn',
  'imagePageText',
  'accountList',
  'userList',
  'jobList',
  'imageList',
  'imagePreview',
  'closeImagePreviewBtn',
  'previewImage',
  'previewTitle',
  'previewInfo',
  'galleryPrev', 'galleryNext', 'previewCount', 'previewSummary',
  'previewZoom', 'previewToggle', 'previewDetails', 'galleryViewport', 'galleryStrip',
  'toast'
];
const el = Object.fromEntries(ids.map((id) => [id, document.querySelector(`#${id}`)]));
const enterAdminButtonText = el.enterAdminBtn.textContent;

enhanceSelects();
bindEvents();
setAuthenticated(false);
bootAdmin();
setInterval(() => {
  if (!state.adminToken || el.dashboard.classList.contains('hidden') || state.loggingIn || state.refreshingSummary) return;
  reloadDashboard().catch((error) => showToast(normalizeErrorMessage(error), true));
}, adminAutoRefreshIntervalMs);

async function bootAdmin() {
  el.adminToken.value = state.adminToken;
  if (!state.adminToken) return;
  await enterAdmin({ silent: true });
}

function selectView(button) {
  const view = button.dataset.view;
  if (state.view === view) {
    if (view === 'images' && !state.images.length) refreshImages(false);
    return;
  }
  state.view = view;
  el.clearLogsBtn.hidden = view !== 'overview' && view !== 'logs';
  document.querySelector('[data-view][aria-current]')?.removeAttribute('aria-current');
  button.setAttribute('aria-current', 'page');
  document.querySelectorAll('[data-page]').forEach(page => { page.hidden = page.dataset.page !== view; });
  el.viewTitle.textContent = { accounts: '账号管理', users: '密钥管理', images: '缓存图库', logs: '运行日志', settings: '系统设置' }[view] || button.textContent;
  if (view === 'accounts') {
    setCollapsiblePanel('accountMonitor', true);
    renderAccounts();
    syncSelectionControls();
  } else if (view === 'users') {
    setCollapsiblePanel('userMonitor', true);
    refreshUsers();
  } else if (view === 'images') {
    refreshImages(false);
  } else if (view === 'logs') {
    setCollapsiblePanel('requestLog', true);
    setCollapsiblePanel('errorLog', true);
    renderJobs(state.summary.jobs);
    renderErrorLogs(state.summary.errorLogs);
  } else if (view === 'overview') {
    renderUsageChart(state.summary.usageHourlyDays);
  }
}

function bindEvents() {
  document.querySelectorAll('[data-view]').forEach(button => {
    button.addEventListener('click', () => selectView(button));
  });
  el.enterAdminBtn.addEventListener('click', enterAdmin);
  el.refreshBtn.addEventListener('click', refreshAdmin);
  el.createUsersBtn.addEventListener('click', createUsers);
  el.saveSettingsBtn.addEventListener('click', saveSettings);
  el.fetchPromptApiModelsBtn.addEventListener('click', fetchPromptApiModelList);
  el.savePromptApiBtn.addEventListener('click', savePromptApiConfig);
  el.addAccountBtn.addEventListener('click', addAccount);
  el.exportAccountsBtn.addEventListener('click', exportAccounts);
  el.importAccountsBtn.addEventListener('click', () => importAccounts('append'));
  el.replaceAccountsBtn.addEventListener('click', () => importAccounts('replace'));
  el.applyAccountProxiesBtn.addEventListener('click', applyAccountProxies);
  el.exportPackageBtn.addEventListener('click', exportPackage);
  el.packageFile.addEventListener('change', loadPackageFile);
  el.importPackageMergeBtn.addEventListener('click', () => importPackage('merge'));
  el.importPackageReplaceBtn.addEventListener('click', () => importPackage('replace'));
  el.selectAllUsers.addEventListener('change', toggleAllUsers);
  el.selectAllAccounts.addEventListener('change', toggleAllAccounts);
  el.deleteUsersBtn.addEventListener('click', deleteSelectedUsers);
  el.deleteZeroBalanceUsersBtn.addEventListener('click', deleteZeroBalanceUsers);
  el.setBalanceBtn.addEventListener('click', () => adjustSelectedUsers('set'));
  el.addBalanceBtn.addEventListener('click', () => adjustSelectedUsers('delta'));
  el.enableAccountsBtn.addEventListener('click', () => setSelectedAccountsEnabled(true));
  el.disableAccountsBtn.addEventListener('click', () => setSelectedAccountsEnabled(false));
  el.refreshAccountQuotaBtn.addEventListener('click', refreshSelectedAccountQuotas);
  el.resetAccountStatsBtn.addEventListener('click', resetSelectedAccountStats);
  el.deleteAccountsBtn.addEventListener('click', deleteSelectedAccounts);
  el.refreshImagesBtn.addEventListener('click', refreshImages);
  el.clearLogsBtn.addEventListener('click', clearLogs);
  for (const prefix of ['accountMonitor', 'userMonitor', 'requestLog', 'errorLog']) {
    el[`${prefix}Toggle`].addEventListener('click', () => {
      const open = el[`${prefix}Body`].hidden;
      setCollapsiblePanel(prefix, open);
      if (!open) return;
      if (prefix === 'userMonitor') refreshUsers();
      if (prefix === 'accountMonitor') renderAccounts();
      if (prefix === 'requestLog') renderJobs(state.summary.jobs);
      if (prefix === 'errorLog') renderErrorLogs(state.summary.errorLogs);
    });
  }
  el.usageDateSelect.addEventListener('change', () => {
    state.selectedUsageDate = el.usageDateSelect.value;
    renderUsageChart(state.summary?.usageHourlyDays || []);
  });
  el.usageChart.addEventListener('scroll', syncUsageChartScroll, true);
  el.usageChart.addEventListener('pointerdown', startChartDrag);
  el.usageChart.addEventListener('pointermove', dragUsageChart);
  el.usageChart.addEventListener('pointerup', stopChartDrag);
  el.usageChart.addEventListener('pointercancel', stopChartDrag);
  el.jobPrevBtn.addEventListener('click', () => changeJobPage(-1));
  el.jobNextBtn.addEventListener('click', () => changeJobPage(1));
  el.imagePrevBtn.addEventListener('click', () => changeImagePage(-1));
  el.imageNextBtn.addEventListener('click', () => changeImagePage(1));
  el.clearImagesBtn.addEventListener('click', clearImages);
  el.userSearch.addEventListener('input', debounce(() => refreshUsers(false), 260));
  el.imageSearch.addEventListener('input', debounce(() => {
    state.imagePage = 1;
    refreshImages(false);
  }, 260));
  el.imageTier.addEventListener('change', () => {
    state.imagePage = 1;
    refreshImages();
  });
  el.imageModel.addEventListener('change', () => {
    state.imagePage = 1;
    refreshImages();
  });
  el.imageRows.addEventListener('change', () => {
    state.imagePage = 1;
    refreshImages();
  });
  el.userList.addEventListener('change', handleUserSelection);
  el.accountList.addEventListener('change', handleAccountSelection);
  el.accountList.addEventListener('click', handleAccountAction);
  el.imageList.addEventListener('click', handleImagePreview);
  window.addEventListener('resize', debounce(() => {
    if (state.view === 'images' && imagePageLimit() !== state.imagePageSize) refreshImages(false);
  }, 320));
  bindGalleryPreview();
  el.adminToken.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') enterAdmin();
  });
}

async function enterAdmin(options = {}) {
  if (state.loggingIn) return;
  state.loggingIn = true;
  setLoginBusy(true);
  try {
    state.adminToken = el.adminToken.value.trim();
    if (!state.adminToken) return showToast('请输入 Admin Token', true);
    await api('/api/admin/ping', { admin: true, timeoutMs: 8000 });
    localStorage.setItem('nai.adminToken', state.adminToken);
    if (!options.silent) showToast('正在加载后台数据...');
    try {
      await reloadDashboard({ fresh: true });
      setAuthenticated(true);
      if (!options.silent) showToast('已进入后台');
    } catch (error) {
      showToast(normalizeErrorMessage(error), true);
    }
  } catch (error) {
    localStorage.removeItem('nai.adminToken');
    state.adminToken = '';
    el.adminToken.value = '';
    setAuthenticated(false);
    if (!options.silent) showToast(normalizeErrorMessage(error), true);
  } finally {
    state.loggingIn = false;
    setLoginBusy(false);
  }
}

function setLoginBusy(isBusy) {
  el.enterAdminBtn.disabled = isBusy;
  el.enterAdminBtn.textContent = isBusy ? '进入中...' : enterAdminButtonText;
}

async function refreshAdmin() {
  if (state.refreshingSummary) return;
  if (!state.adminToken) return showToast('请先进入后台', true);
  state.refreshingSummary = true;
  const buttonText = el.refreshBtn.textContent;
  el.refreshBtn.disabled = true;
  el.refreshBtn.textContent = '刷新中...';
  try {
    await reloadDashboard({ fresh: true });
    showToast('监控已刷新');
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  } finally {
    state.refreshingSummary = false;
    el.refreshBtn.disabled = false;
    el.refreshBtn.textContent = buttonText;
  }
}

function setAuthenticated(isAuthenticated) {
  el.loginPanel.classList.toggle('hidden', isAuthenticated);
  el.dashboard.classList.toggle('hidden', !isAuthenticated);
  el.refreshBtn.classList.toggle('hidden', !isAuthenticated);
}

async function reloadDashboard(options = {}) {
  const summary = await loadSummary(options);
  renderSummary(summary);
  if (state.view === 'users' && state.userMonitorExpanded) await refreshUsers();
  if (state.view === 'images') await refreshImages(false);
}

async function loadSummary({ fresh = false } = {}) {
  const sequence = ++state.summaryRequestSequence;
  const summary = await api(`/api/admin/summary?revealTokens=1${fresh ? '&fresh=1' : ''}`, { admin: true });
  if (sequence !== state.summaryRequestSequence && state.summary) return state.summary;
  const users = state.summary?.users || [];
  state.summary = {
    ...summary,
    users
  };
  state.userTotal = Number(state.summary.userCount ?? state.userTotal ?? users.length);
  pruneSelections();
  return state.summary;
}

async function refreshUsers(withToast = false) {
  const sequence = ++state.userRequestSequence;
  try {
    const params = new URLSearchParams({ limit: String(userRenderLimit), offset: '0' });
    const q = el.userSearch.value.trim();
    if (q) params.set('q', q);
    const page = await api(`/api/admin/users?${params.toString()}`, { admin: true });
    if (!state.summary || sequence !== state.userRequestSequence) return;
    state.summary.users = page.users || [];
    state.userTotal = Number(page.total || 0);
    state.userMatched = Number(page.matched ?? state.userTotal);
    pruneSelections();
    renderUsers(state.summary.users);
    if (withToast) showToast('密钥列表已刷新');
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  }
}

async function createUsers() {
  if (!el.userCount.reportValidity() || !el.userCredits.reportValidity()) return;
  el.createUsersBtn.disabled = true;
  try {
    const data = await api('/api/admin/users', {
      method: 'POST',
      admin: true,
      body: {
        count: Number(el.userCount.value),
        credits: Number(el.userCredits.value),
        note: el.userNote.value.trim()
      }
    });
    const tokens = data.users.map((user) => user.token).join('\n');
    el.newUsersOutput.value = tokens;
    downloadText(`sta1n-keys-${dateStamp()}.txt`, `${tokens}\n`);
    showToast('STA1N 密钥已生成，TXT 已下载');
    await refreshAdmin();
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  } finally {
    el.createUsersBtn.disabled = false;
  }
}

async function saveSettings() {
  try {
    const maxCacheImages = Number(el.maxCacheImages.value);
    if (!Number.isFinite(maxCacheImages)) return showToast('请输入有效缓存数量', true);
    const settings = await api('/api/settings', {
      method: 'PUT',
      admin: true,
      body: {
        maxCacheImages
      }
    });
    el.maxCacheImages.value = settings.maxCacheImages;
    const summary = await loadSummary();
    renderSummary(summary);
    showToast('设置已保存');
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  }
}

async function fetchPromptApiModelList() {
  const baseUrl = el.promptApiBaseUrl.value.trim();
  if (!baseUrl) return showToast('请输入 API 地址', true);
  const buttonText = el.fetchPromptApiModelsBtn.textContent;
  el.fetchPromptApiModelsBtn.disabled = true;
  el.fetchPromptApiModelsBtn.textContent = '获取中...';
  try {
    const data = await api('/api/admin/prompt-api/models', {
      method: 'POST',
      admin: true,
      timeoutMs: 30000,
      body: {
        baseUrl,
        apiKey: el.promptApiKey.value.trim()
      }
    });
    const current = el.promptApiModel.value;
    const selected = data.models.includes(current) ? current : data.models[0] || '';
    setPromptApiModelOptions(data.models, selected);
    el.promptApiStatus.textContent = `已获取 ${data.models.length} 个模型`;
    showToast(`已获取 ${data.models.length} 个模型`);
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  } finally {
    el.fetchPromptApiModelsBtn.disabled = false;
    el.fetchPromptApiModelsBtn.textContent = buttonText;
  }
}

async function savePromptApiConfig() {
  const baseUrl = el.promptApiBaseUrl.value.trim();
  const model = el.promptApiModel.value.trim();
  if (!baseUrl) return showToast('请输入 API 地址', true);
  if (!model) return showToast('请先获取并选择模型', true);
  const buttonText = el.savePromptApiBtn.textContent;
  el.savePromptApiBtn.disabled = true;
  el.savePromptApiBtn.textContent = '保存中...';
  try {
    const config = await api('/api/admin/prompt-api', {
      method: 'PUT',
      admin: true,
      body: {
        baseUrl,
        apiKey: el.promptApiKey.value.trim(),
        model
      }
    });
    renderPromptApiConfig(config, true);
    if (state.summary?.settings) state.summary.settings.promptApi = config;
    showToast('提示词 API 配置已保存');
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  } finally {
    el.savePromptApiBtn.disabled = false;
    el.savePromptApiBtn.textContent = buttonText;
  }
}

function renderPromptApiConfig(config = {}, force = false) {
  if (state.promptApiConfigLoaded && !force) return;
  state.promptApiConfigLoaded = true;
  el.promptApiBaseUrl.value = config.baseUrl || '';
  el.promptApiKey.value = '';
  el.promptApiKey.placeholder = config.apiKeyConfigured ? '密钥已保存，留空保持不变' : '输入 API 密钥';
  setPromptApiModelOptions(config.model ? [config.model] : [], config.model || '');
  el.promptApiStatus.textContent = config.configured ? `已配置 · ${config.model}` : '尚未配置';
}

function setPromptApiModelOptions(models = [], selected = '') {
  const options = Array.from(new Set([...models, selected].map((item) => String(item || '').trim()).filter(Boolean)));
  el.promptApiModel.innerHTML = options.length
    ? options.map((model) => `<option value="${escapeHtml(model)}">${escapeHtml(model)}</option>`).join('')
    : '<option value="">请先获取模型</option>';
  el.promptApiModel.value = selected || options[0] || '';
  refreshSelect(el.promptApiModel);
}

async function addAccount() {
  try {
    await api('/api/admin/accounts', {
      method: 'POST',
      admin: true,
      body: {
        name: el.accountName.value.trim(),
        token: el.accountToken.value.trim(),
        proxyUrl: el.accountProxy.value.trim()
      }
    });
    el.accountToken.value = '';
    el.accountProxy.value = '';
    showToast('账号已加入池');
    await refreshAdmin();
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  }
}

async function exportAccounts() {
  try {
    const data = await api('/api/admin/accounts/export', { admin: true });
    downloadJson(`novelai-accounts-${dateStamp()}.json`, data);
    el.accountImportText.value = data.accounts.map((account) => [account.name || '', account.token, account.proxyUrl || '', account.weight || 1].join(',')).join('\n');
    showToast('账号 token 已导出');
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  }
}

async function importAccounts(mode) {
  try {
    const tokens = el.accountImportText.value.trim();
    if (!tokens) return showToast('请先粘贴 token', true);
    if (mode === 'replace' && !confirm('覆盖导入会替换当前账号池，确定继续？')) return;
    const data = await api('/api/admin/accounts/import', {
      method: 'POST',
      admin: true,
      body: { mode, tokens }
    });
    showToast(`账号池现在有 ${data.accounts.length} 个账号`);
    await refreshAdmin();
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  }
}

async function applyAccountProxies() {
  try {
    const proxies = el.accountProxyImportText.value.trim();
    if (!proxies) return showToast('请先粘贴 SOCKS5 代理', true);
    const data = await api('/api/admin/accounts/proxies', {
      method: 'POST',
      admin: true,
      body: { proxies }
    });
    showToast(`已给 ${data.applied} 个账号应用代理`);
    await refreshAdmin();
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  }
}

async function exportPackage() {
  try {
    const data = await api('/api/admin/export', { admin: true });
    downloadJson(`sta1n-package-${dateStamp()}.json`, data);
    showToast('完整数据包已导出');
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  }
}

async function loadPackageFile() {
  const file = el.packageFile.files?.[0];
  if (!file) return;
  el.packageImportText.value = await file.text();
  showToast('数据包已载入');
}

async function importPackage(mode) {
  try {
    const text = el.packageImportText.value.trim();
    if (!text) return showToast('请先选择或粘贴数据包', true);
    if (mode === 'replace' && !confirm('覆盖导入会替换当前全部数据，确定继续？')) return;
    const parsed = JSON.parse(text);
    const data = parsed.data || parsed.package || parsed;
    const result = await api('/api/admin/import', {
      method: 'POST',
      admin: true,
      body: { mode, data }
    });
    showToast(`导入完成：${result.users} 个密钥，${result.accounts} 个账号`);
    await refreshAdmin();
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  }
}

async function deleteSelectedUsers() {
  try {
    const ids = Array.from(state.selectedUsers);
    if (!ids.length) return showToast('请先选择密钥', true);
    if (!confirm(`确定删除 ${ids.length} 个密钥？`)) return;
    const result = await api('/api/admin/users', {
      method: 'DELETE',
      admin: true,
      body: { ids }
    });
    state.selectedUsers.clear();
    showToast(`已删除 ${result.deleted} 个密钥`);
    await refreshAdmin();
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  }
}

async function deleteZeroBalanceUsers() {
  try {
    if (!confirm('确定删除全部没有融合记录的 0 额度密钥？')) return;
    const result = await api('/api/admin/users', {
      method: 'DELETE',
      admin: true,
      body: { zeroBalance: true }
    });
    state.selectedUsers.clear();
    showToast(`已删除 ${result.deleted} 个 0 额度密钥`);
    await refreshAdmin();
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  }
}

async function adjustSelectedUsers(mode) {
  try {
    const ids = Array.from(state.selectedUsers);
    if (!ids.length) return showToast('请先选择密钥', true);
    const value = Number(el.balanceAdjustValue.value);
    if (!Number.isFinite(value)) return showToast('请输入有效额度', true);
    await api('/api/admin/users', {
      method: 'PATCH',
      admin: true,
      body: mode === 'set' ? { ids, setBalance: value } : { ids, delta: value }
    });
    showToast(mode === 'set' ? '额度已设置' : '额度已调整');
    await refreshAdmin();
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  }
}

async function deleteSelectedAccounts() {
  try {
    const ids = Array.from(state.selectedAccounts);
    if (!ids.length) return showToast('请先选择账号', true);
    if (!confirm(`确定删除 ${ids.length} 个账号？`)) return;
    const result = await api('/api/admin/accounts', {
      method: 'DELETE',
      admin: true,
      body: { ids }
    });
    state.selectedAccounts.clear();
    await reloadDashboard();
    showToast(`已删除 ${result.deleted} 个账号`);
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  }
}

async function setSelectedAccountsEnabled(enabled) {
  try {
    const ids = Array.from(state.selectedAccounts);
    if (!ids.length) return showToast('请先选择账号', true);
    await api('/api/admin/accounts', {
      method: 'PATCH',
      admin: true,
      body: { ids, enabled }
    });
    await reloadDashboard();
    showToast(enabled ? '账号已启用' : '账号已禁用');
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  }
}

async function refreshSelectedAccountQuotas() {
  if (state.refreshingQuotas) return;
  const selectedIds = Array.from(state.selectedAccounts);
  const allIds = (state.summary?.accounts || []).map((account) => account.id);
  const ids = selectedIds.length ? selectedIds : allIds;
  if (!ids.length) return showToast('暂无账号可刷新', true);
  state.refreshingQuotas = true;
  el.refreshAccountQuotaBtn.disabled = true;
  try {
    let ok = 0;
    let failed = 0;
    let active = 0;
    let completed = 0;
    const total = ids.length;
    const concurrency = Math.min(5, total);
    const updateProgress = () => {
      el.refreshAccountQuotaBtn.textContent = `刷新中 ${completed}/${total}，进行中 ${active}，并发 ${concurrency}`;
    };
    updateProgress();
    showToast(`正在并发刷新点数、会员和 V5 额度，每次 ${concurrency} 个账号`);
    await mapLimit(ids, 5, async (id) => {
      active += 1;
      state.refreshingAccounts.add(id);
      updateProgress();
      refreshAccountRow(id);
      try {
        const result = await api('/api/admin/accounts/quota', {
          method: 'POST',
          admin: true,
          body: { ids: [id] },
          timeoutMs: accountQuotaTimeoutMs
        });
        ok += Number(result.ok || 0);
        failed += Number(result.failed || 0);
        (result.accounts || []).forEach(replaceSummaryAccount);
      } catch (error) {
        failed += 1;
        showToast(normalizeErrorMessage(error), true);
      } finally {
        active -= 1;
        completed += 1;
        state.refreshingAccounts.delete(id);
        updateProgress();
        refreshAccountRow(id);
      }
    });
    showToast(`点数、会员和 V5 额度已刷新：成功 ${ok} 个，失败 ${failed} 个`);
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  } finally {
    state.refreshingQuotas = false;
    state.refreshingAccounts.clear();
    el.refreshAccountQuotaBtn.disabled = false;
    el.refreshAccountQuotaBtn.textContent = '刷新点数 / 会员 / V5额度';
    syncSelectionControls();
  }
}

async function testAccount(accountId) {
  if (!accountId || state.testingAccounts.has(accountId)) return;
  try {
    state.testingAccounts.add(accountId);
    refreshAccountRow(accountId);
    const result = await api(`/api/admin/accounts/${encodeURIComponent(accountId)}/test`, {
      method: 'POST',
      admin: true
    });
    replaceSummaryAccount(result.account);
    showToast(result.message || (result.ok ? '账号测试通过' : '账号测试失败'), !result.ok);
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  } finally {
    state.testingAccounts.delete(accountId);
    refreshAccountRow(accountId);
    syncSelectionControls();
  }
}

function replaceSummaryAccount(account) {
  if (!account || !state.summary?.accounts) return;
  const index = state.summary.accounts.findIndex((item) => item.id === account.id);
  if (index >= 0) state.summary.accounts[index] = account;
}

async function resetSelectedAccountStats() {
  try {
    const ids = Array.from(state.selectedAccounts);
    if (!ids.length) return showToast('请先选择账号', true);
    if (!confirm(`确定重置 ${ids.length} 个账号的监控数据吗？运行中、成功、失败和最近使用时间会清零。`)) return;
    const result = await resetAccountStats(ids);
    await reloadDashboard();
    showToast(`已重置 ${result.reset} 个账号`);
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  }
}

async function resetAccountStats(ids) {
  return resetAccountStatsByPackage(ids);
}

async function resetAccountStatsByPackage(ids) {
  const exported = await api('/api/admin/export', { admin: true });
  const data = exported.data || exported.package || exported;
  const idSet = new Set(ids);
  let reset = 0;
  const now = new Date().toISOString();
  data.accounts = (data.accounts || []).map((account) => {
    if (!idSet.has(account.id)) return account;
    reset += 1;
    return {
      ...account,
      inFlight: 0,
      total: 0,
      failures: 0,
      lastUsedAt: '',
      updatedAt: now
    };
  });
  if (!reset) throw new Error('没有找到匹配账号');
  await api('/api/admin/import', {
    method: 'POST',
    admin: true,
    body: { mode: 'merge', data }
  });
  return { reset };
}

async function refreshImages(withToast = true) {
  const sequence = ++state.imageRequestSequence;
  if (!state.images.length) el.imageCountText.textContent = '正在加载图片…';
  try {
    const limit = imagePageLimit();
    const params = new URLSearchParams({
      limit: String(limit),
      offset: String((state.imagePage - 1) * limit)
    });
    const q = el.imageSearch.value.trim();
    if (q) params.set('q', q);
    if (el.imageTier.value) params.set('tier', el.imageTier.value);
    if (el.imageModel.value) params.set('model', el.imageModel.value);
    const data = await api(`/api/admin/images?${params.toString()}`, { admin: true });
    if (sequence !== state.imageRequestSequence) return;
    const matched = data.matched ?? 0;
    const pageCount = Math.max(1, Math.ceil(matched / limit));
    if (state.imagePage > pageCount) {
      state.imagePage = pageCount;
      return refreshImages(withToast);
    }
    state.images = data.images || [];
    state.imagePageSize = limit;
    state.imageTotal = Number(data.total ?? state.imageTotal ?? state.images.length);
    state.imageMatched = matched;
    renderImages(data);
    if (withToast) showToast('缓存图片已刷新');
  } catch (error) {
    if (sequence !== state.imageRequestSequence) return;
    if (!state.images.length) el.imageCountText.textContent = '加载失败，请点击刷新列表';
    showToast(normalizeErrorMessage(error), true);
  }
}

async function clearImages() {
  try {
    const q = el.imageSearch.value.trim();
    const message = q
      ? `确定清理当前搜索匹配的缓存图片？搜索词：${q}`
      : '确定清理全部缓存图片？此操作不会删除密钥和账号。';
    if (!confirm(message)) return;
    const result = await api('/api/admin/images', {
      method: 'DELETE',
      admin: true,
      body: q ? { q } : { all: true }
    });
    const summary = await loadSummary();
    renderSummary(summary);
    await refreshImages(false);
    showToast(`已清理 ${result.deleted} 张缓存图`);
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  }
}

async function clearLogs() {
  try {
    const message = '确定清空请求日志吗？会清除已完成和失败的历史记录，并重置图表和错误日志；排队中、生成中的任务不受影响。';
    if (!confirm(message)) return;
    const result = await api('/api/admin/logs', {
      method: 'DELETE',
      admin: true
    });
    state.jobPage = 1;
    state.selectedUsageDate = '';
    const summary = await loadSummary();
    renderSummary(summary);
    showToast(`已清空 ${formatNumber(result.removed || 0)} 条日志`);
  } catch (error) {
    showToast(normalizeErrorMessage(error), true);
  }
}

function renderSummary(summary) {
  const enabledAccounts = summary.accounts.filter((account) => account.enabled).length;
  const requestStats = requestStats1h(summary);
  el.metricGenerated1m.textContent = formatNumber(summary.generationStats1m?.total || 0);
  el.metricSpeed1h.textContent = formatGenerationSpeed(summary.generationSpeed1h);
  el.metricCredits.textContent = `${formatPercent(requestStats.successRate)}%`;
  el.metricAccounts.textContent = enabledAccounts;
  el.accountTotal.textContent = `共 ${formatNumber(summary.accounts.length)} 个账号`;
  el.recentJobs.textContent = `共 ${formatNumber(requestStats.total)} 次请求`;
  el.cacheLimit.textContent = `上限 ${formatNumber(summary.settings?.maxCacheImages ?? 500)} 张`;
  el.lastUpdate.textContent = '更新于 ' + new Date().toLocaleTimeString('zh-CN', { hour12: false });
  const imageTotal = summaryImageTotal(summary);
  if (imageTotal !== null) {
    el.metricImages.textContent = imageTotal;
    state.imageTotal = imageTotal;
  } else if (!state.imageTotal) {
    el.metricImages.textContent = '统计中';
  }
  el.accountCount.textContent = `${summary.accounts.length} 个账号`;
  if (document.activeElement !== el.maxCacheImages) el.maxCacheImages.value = summary.settings?.maxCacheImages ?? 500;
  renderPromptApiConfig(summary.settings?.promptApi || {});

  if (state.view === 'overview') renderUsageChart(summary.usageHourlyDays);
  if (state.view === 'accounts') renderAccounts(summary.accounts);
  if (state.view === 'logs') {
    renderErrorLogs(summary.errorLogs);
    renderJobs(summary.jobs);
  }
  syncSelectionControls();
}

function setCollapsiblePanel(prefix, isExpanded) {
  state[`${prefix}Expanded`] = isExpanded;
  const panel = el[`${prefix}Panel`];
  const body = el[`${prefix}Body`];
  const toggle = el[`${prefix}Toggle`];
  if (!panel || !body || !toggle) return;
  body.hidden = !isExpanded;
  panel.classList.toggle('is-collapsed', !isExpanded);
  toggle.textContent = isExpanded ? '收起' : '展开';
  toggle.setAttribute('aria-expanded', String(isExpanded));
}

function syncUsageChartScroll(event) {
  const source = event.target?.closest?.('.usage-chart-scroll');
  if (!source || !el.usageChart.contains(source) || state.chartScrollSyncing) return;
  state.chartScrollSyncing = true;
  el.usageChart.querySelectorAll('.usage-chart-scroll').forEach((target) => {
    if (target !== source) target.scrollLeft = source.scrollLeft;
  });
  requestAnimationFrame(() => {
    state.chartScrollSyncing = false;
  });
}

function startChartDrag(event) {
  if (event.button !== 0) return;
  const source = event.target?.closest?.('.usage-chart-scroll');
  if (!source) return;
  state.chartDrag = {
    source,
    pointerId: event.pointerId,
    startX: event.clientX,
    scrollLeft: source.scrollLeft
  };
  source.classList.add('dragging');
  source.setPointerCapture?.(event.pointerId);
}

function dragUsageChart(event) {
  const drag = state.chartDrag;
  if (!drag || drag.pointerId !== event.pointerId) return;
  drag.source.scrollLeft = drag.scrollLeft - (event.clientX - drag.startX);
  event.preventDefault();
}

function stopChartDrag(event) {
  const drag = state.chartDrag;
  if (!drag || drag.pointerId !== event.pointerId) return;
  drag.source.classList.remove('dragging');
  drag.source.releasePointerCapture?.(event.pointerId);
  state.chartDrag = null;
}

function summaryImageTotal(summary = {}) {
  const value = summary.imageCount ?? summary.imageTotal ?? summary.cacheImageCount;
  const total = Number(value);
  return Number.isFinite(total) ? total : null;
}

function requestStats1h(summary) {
  if (summary.jobStats1h) {
    return {
      done: Number(summary.jobStats1h.done || 0),
      failed: Number(summary.jobStats1h.failed || 0),
      total: Number(summary.jobStats1h.total || 0),
      successRate: Number(summary.jobStats1h.successRate || 0)
    };
  }
  const since = Date.now() - 60 * 60 * 1000;
  const stats = (summary.jobs || []).reduce((current, job) => {
    const createdAt = Date.parse(job.createdAt || '');
    if (!createdAt || createdAt < since) return current;
    if (job.status === 'done') current.done += 1;
    if (job.status === 'failed') current.failed += 1;
    return current;
  }, { done: 0, failed: 0 });
  stats.total = stats.done + stats.failed;
  stats.successRate = stats.total ? stats.done / stats.total : 0;
  return stats;
}

function renderUsageChart(days) {
  const data = (Array.isArray(days) ? days : []).filter((day) => day?.date);
  if (!data.length) {
    state.selectedUsageDate = '';
    el.usageDateSelect.innerHTML = '';
    el.usageDateSelect.disabled = true;
    refreshSelect(el.usageDateSelect);
    el.usageChartSummary.textContent = '北京时间，按 00:00-23:00 小时统计';
    el.usageChart.innerHTML = '<div class="empty small">暂无图表数据</div>';
    return;
  }

  const newestFirst = data.slice().reverse();
  const availableDates = new Set(data.map((day) => day.date));
  if (!state.selectedUsageDate || !availableDates.has(state.selectedUsageDate)) {
    state.selectedUsageDate = newestFirst[0].date;
  }
  const selectedDay = data.find((day) => day.date === state.selectedUsageDate) || newestFirst[0];
  el.usageDateSelect.disabled = false;
  el.usageDateSelect.innerHTML = newestFirst.map((day) => (
    `<option value="${escapeHtml(day.date)}"${day.date === selectedDay.date ? ' selected' : ''}>${escapeHtml(day.date)}</option>`
  )).join('');
  el.usageDateSelect.value = selectedDay.date;
  refreshSelect(el.usageDateSelect);

  const totalRequests = Number(selectedDay.total || 0);
  const totalDone = Number(selectedDay.done || 0);
  const totalFailed = Number(selectedDay.failed || 0);
  const totalCredits = Number(selectedDay.credits || 0);
  const failureRate = totalRequests ? totalFailed / totalRequests : 0;
  el.usageChartSummary.textContent = '北京时间 · 每小时统计';
  el.usageChart.innerHTML = `<div class="chart-stat-row">
    <span><b>${formatNumber(totalRequests)}</b> 当天请求</span>
    <span><b>${formatNumber(totalCredits)}</b> 当天点数消耗</span>
    <span><b>${formatNumber(totalDone)}</b> 成功</span>
    <span><b>${formatNumber(totalFailed)}</b> 失败</span>
    <span><b>${formatPercent(failureRate)}%</b> 当天失败率</span>
  </div>
  ${renderSelectedUsageChart(selectedDay)}`;
}

function renderSelectedUsageChart(day) {
  const hours = normalizeChartHours(day.hours);
  return '<div class="usage-chart-stack">' + hourlyChart(hours, false) + hourlyChart(hours, true) + '</div>';
}

function hourlyChart(hours, failure) {
  const value = failure ? hour => hourFailureRate(hour) * 100 : hour => hour.total;
  const title = failure ? '每小时失败率' : '每小时请求次数';
  const peak = Math.max(...hours.map(value));
  const ceiling = failure ? Math.max(5, Math.ceil(peak / 5) * 5) : Math.max(4, Math.ceil(peak / 4) * 4);
  const valid = hour => !failure || hour.total > 0;
  const x = hour => 64 + hour.hour * 46;
  const y = hour => 166 - 144 * value(hour) / ceiling;
  const id = failure ? 'failure' : 'requests';
  const grid = [0, 1, 2, 3, 4].map(i => {
    const tick = ceiling * i / 4;
    const label = failure ? tick + '%' : formatNumber(tick);
    return `<path class="chart-grid" d="M52 ${166 - i * 36}H1134"/><text x="42" y="${170 - i * 36}" text-anchor="end">${label}</text>`;
  }).join('');
  // Leave gaps in the rate curve for hours without requests.
  const line = hours.map((hour, i) => valid(hour)
    ? `${i && valid(hours[i - 1]) ? 'L' : 'M'}${x(hour)} ${y(hour)}` : '').join('');
  const points = hours.map(hour => {
    const px = x(hour);
    const label = escapeHtml(hour.label);
    const tick = `<text x="${px}" y="194" text-anchor="middle">${label}</text>`;
    if (!valid(hour)) return tick;
    const py = y(hour);
    const rate = hour.total ? formatPercent(hourFailureRate(hour)) + '%' : '无请求';
    const detail = `${label} · ${formatNumber(hour.total)} 次 · 失败率 ${rate}`;
    const count = `成功 ${formatNumber(hour.done)} 次 · 失败 ${formatNumber(hour.failed)} 次`;
    return `${tick}<g class="chart-hour-point" tabindex="0" aria-label="${detail}，${count}">
      <circle cx="${px}" cy="${py}" r="4"/>
      <rect x="${px-22}" y="6" width="44" height="170" fill="transparent"/>
      <g class="chart-tip" transform="translate(${Math.min(900, Math.max(50, px-117))} ${py < 80 ? py + 10 : py - 66})">
        <rect width="234" height="56" rx="9"/><text x="12" y="22">${detail}</text><text x="12" y="42">${count}</text>
      </g></g>`;
  }).join('');
  const peakLabel = failure ? '最高 ' + peak.toFixed(2) + '%' : '峰值 ' + formatNumber(peak) + ' 次';
  return `<article class="usage-chart-block ${id}">
    <div class="usage-chart-heading"><strong>${title}</strong><span>${line ? peakLabel : '暂无请求'}</span></div>
    <div class="usage-chart-scroll">
      <svg class="single-hourly-chart" viewBox="0 0 1152 208" role="img" aria-label="${title}">
        ${grid}
        ${failure ? '' : `<defs><linearGradient id="area" x2="0" y2="1"><stop stop-color="currentColor" stop-opacity=".23"/><stop offset="1" stop-color="currentColor" stop-opacity=".015"/></linearGradient></defs>
        <path d="${line}L1122 166H64Z" fill="url(#area)"/>`}
        <path d="${line}" class="chart-line"/>${points}
      </svg>
    </div>
  </article>`;
}

function normalizeChartHours(hours) {
  const byHour = new Map((Array.isArray(hours) ? hours : []).map((hour) => [Number(hour.hour), hour]));
  return Array.from({ length: 24 }, (_, hour) => {
    const item = byHour.get(hour) || {};
    return {
      hour,
      label: item.label || `${String(hour).padStart(2, '0')}:00`,
      done: Number(item.done || 0),
      failed: Number(item.failed || 0),
      total: Number(item.total || 0),
      successRate: Number(item.successRate || 0)
    };
  });
}

function hourFailureRate(hour) {
  const total = Number(hour?.total || 0);
  return total ? Number(hour?.failed || 0) / total : 0;
}

function renderErrorLogs(logs) {
  const list = Array.isArray(logs) ? logs : [];
  el.errorLogCount.textContent = list.length ? `最近 7 天账号真实错误 · ${list.length} 条` : '最近 7 天没有账号真实错误';
  if (!state.errorLogExpanded) return;
  el.errorLogList.innerHTML = list.length
    ? list.map(renderErrorLog).join('')
    : '<div class="empty small">最近 7 天没有账号真实错误</div>';
}

function renderErrorLog(log) {
  const requestJson = escapeHtml(JSON.stringify(log.request || {}, null, 2));
  const routeText = log.accountRouteId ? `账号 #${log.accountRouteId}` : '未路由账号';
  const sourceText = log.source === 'direct' ? 'URL' : '网页';
  const detail = log.errorDetail || log.error || '未知错误';
  return `<article class="data-row error-log-row">
    <div class="row-main">
      <div class="row-heading">
        <span class="status-badge danger">失败</span>
        <strong>${escapeHtml(log.error || '未知错误')}</strong>
      </div>
      <span class="step-route">${escapeHtml([sourceText, routeText, formatDuration(log.durationMs), formatBeijingDate(log.updatedAt)].filter(Boolean).join(' · '))}</span>
      <details class="error-detail">
        <summary>查看失败原因和请求参数</summary>
        <div class="error-detail-grid">
          <div>
            <strong>失败原因</strong>
            <pre>${escapeHtml(detail)}</pre>
          </div>
          <div>
            <strong>请求参数</strong>
            <pre>${requestJson}</pre>
          </div>
        </div>
      </details>
    </div>
    <div class="pill">${escapeHtml(log.userToken || '-')}</div>
  </article>`;
}

function renderJobs(jobs) {
  const logJobs = requestLogJobs(jobs);
  const pageCount = Math.max(1, Math.ceil(logJobs.length / jobPageSize));
  if (state.jobPage > pageCount) state.jobPage = pageCount;
  const start = (state.jobPage - 1) * jobPageSize;
  const pageJobs = logJobs.slice(start, start + jobPageSize);
  el.jobCountText.textContent = logJobs.length
    ? `${start + 1}-${start + pageJobs.length} / ${logJobs.length} 条失败`
    : '0 条失败';
  if (!state.requestLogExpanded) return;
  el.jobList.innerHTML = pageJobs.length
    ? pageJobs.map(renderJob).join('')
    : '<div class="empty small">暂无失败请求</div>';
  el.jobPageText.textContent = `第 ${state.jobPage} / ${pageCount} 页`;
  el.jobPrevBtn.disabled = state.jobPage <= 1;
  el.jobNextBtn.disabled = state.jobPage >= pageCount;
}

function requestLogJobs(jobs = []) {
  return (Array.isArray(jobs) ? jobs : []).filter((job) => job.status === 'failed');
}

function renderUsers(users) {
  el.userCountText.textContent = el.userSearch.value.trim()
    ? `${state.userMatched} / ${state.userTotal} 个密钥`
    : `${state.userTotal} 个密钥`;
  if (!state.userMonitorExpanded || state.view !== 'users') return;
  const visible = visibleUsers(users);
  el.userList.innerHTML = visible.length
    ? visible.map(renderUser).join('')
    : '<div class="empty small">没有匹配的密钥</div>';
  syncSelectionControls();
}

function renderImages(data) {
  const total = Number(data?.total ?? state.imageTotal ?? 0);
  const matched = Number(data?.matched ?? state.imageMatched ?? total);
  const pageCount = Math.max(1, Math.ceil(matched / state.imagePageSize));
  const offset = data?.offset ?? (state.imagePage - 1) * state.imagePageSize;
  const start = matched ? offset + 1 : 0;
  const end = offset + state.images.length;
  const filterText = [el.imageTier.value, imageModelVersion(el.imageModel.value)].filter(Boolean).join(' · ');
  el.imageCountText.textContent = `${formatNumber(start)}–${formatNumber(end)} / ${formatNumber(matched)} 张${filterText ? ' · ' + filterText : ''}`;
  el.metricImages.textContent = Number.isFinite(total) ? total : '统计中';
  el.imageList.innerHTML = state.images.length
    ? galleryRows(state.images)
    : '<div class="empty small">暂无缓存图片</div>';
  el.imagePageText.textContent = `第 ${state.imagePage} / ${pageCount} 页`;
  el.imagePrevBtn.disabled = state.imagePage <= 1;
  el.imageNextBtn.disabled = state.imagePage >= pageCount;
}

function renderAccounts(accounts = state.summary?.accounts || []) {
  if (!state.accountMonitorExpanded || state.view !== 'accounts') return;
  const sortedAccounts = sortAccountsByRouteDesc(accounts);
  el.accountList.innerHTML = sortedAccounts.length
    ? sortedAccounts.map(renderAccount).join('')
    : '<div class="empty small">暂无账号</div>';
}

function refreshAccountRow(id) {
  if (state.view !== 'accounts' || !state.accountMonitorExpanded) return;
  const row = el.accountList.querySelector(`.account-select[value="${CSS.escape(id)}"]`)?.closest('.account-row');
  const account = state.summary.accounts.find(item => item.id === id);
  if (row && account) row.outerHTML = renderAccount(account);
}

function sortAccountsByRouteDesc(accounts = []) {
  return accounts.slice().sort((a, b) => accountRouteNumber(b) - accountRouteNumber(a));
}

function accountRouteNumber(account) {
  const value = Number(account?.routeId || 0);
  return Number.isFinite(value) ? value : 0;
}

async function mapLimit(items, limit, mapper) {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const index = next;
      next += 1;
      await mapper(items[index], index);
    }
  });
  await Promise.all(workers);
}

function changeJobPage(delta) {
  const jobs = requestLogJobs(state.summary?.jobs || []);
  const pageCount = Math.max(1, Math.ceil(jobs.length / jobPageSize));
  state.jobPage = Math.max(1, Math.min(pageCount, state.jobPage + delta));
  renderJobs(state.summary?.jobs || []);
}

async function changeImagePage(delta) {
  const pageCount = Math.max(1, Math.ceil(state.imageMatched / state.imagePageSize));
  const nextPage = Math.max(1, Math.min(pageCount, state.imagePage + delta));
  if (nextPage === state.imagePage) return;
  state.imagePage = nextPage;
  await refreshImages(false);
}

function renderAccount(account) {
  const checked = state.selectedAccounts.has(account.id) ? 'checked' : '';
  const testing = state.testingAccounts.has(account.id);
  const refreshing = state.refreshingAccounts.has(account.id);
  const status = account.enabled ? '已启用' : '已禁用';
  const statusClass = account.enabled ? 'ok' : 'muted';
  const stats1h = account.stats1h || { done: 0, failed: 0, total: 0, successRate: 0 };
  const proxyText = account.proxyUrl ? `SOCKS5 ${account.proxyUrl}` : 'SOCKS5 -';
  const quotaText = account.quotaError
    ? '点数查询失败'
    : account.quotaPoints === null || account.quotaPoints === undefined
      ? '点数未查询'
      : `${formatNumber(account.quotaPoints)} 点`;
  const tierText = account.quotaError ? '会员查询失败' : accountTierText(account);
  const tierClass = account.quotaError ? 'tier-error' : accountTierClass(account);
  const v5UsageText = account.quotaError
    ? 'V5额度查询失败'
    : account.v5UsagePercent === null || account.v5UsagePercent === undefined
      ? 'V5额度未查询'
      : account.v5UsageIsNegative
        ? 'V5额度已耗尽'
        : `V5剩余 ${formatNumber(account.v5UsagePercent)}%`;
  return `<article class="data-row selectable account-row">
    <input class="row-check account-select" type="checkbox" value="${escapeHtml(account.id)}" ${checked} />
    <div class="row-main">
      <div class="row-heading">
        <span class="route-badge">#${escapeHtml(account.routeId || '-')}</span>
        <span class="tier-badge ${tierClass}">${escapeHtml(tierText)}</span>
        <strong>${escapeHtml(account.name || 'NovelAI 账号')}</strong>
        <span class="status-badge ${statusClass}">${status}</span>
      </div>
      <span class="token-text">${escapeHtml(account.token)}</span>
      <span class="token-text">${escapeHtml(proxyText)}</span>
    </div>
    <div class="row-stats">
      <span><b>${escapeHtml(quotaText)}</b></span>
      <span><b>${escapeHtml(v5UsageText)}</b></span>
      <span><b>${formatPercent(stats1h.successRate)}</b>% 1h成功率</span>
      <button class="row-action account-test-btn" type="button" data-account-id="${escapeHtml(account.id)}" ${testing || refreshing ? 'disabled' : ''}>${refreshing ? '刷新中' : testing ? '测试中' : '测试'}</button>
    </div>
  </article>`;
}

function renderUser(user) {
  const checked = state.selectedUsers.has(user.id) ? 'checked' : '';
  const mergeTrace = userMergeTrace(user);
  return `<article class="data-row selectable user-row">
    <input class="row-check user-select" type="checkbox" value="${escapeHtml(user.id)}" ${checked} />
    <div class="row-main">
      <strong class="token-text">${escapeHtml(user.token)}</strong>
      <span>${escapeHtml(user.note || user.sourceCard || '未备注')} · ${formatDate(user.createdAt)}</span>
      ${mergeTrace.map((line) => `<span class="merge-trace">${escapeHtml(line)}</span>`).join('')}
    </div>
    <div class="pill">${user.balance} 点</div>
  </article>`;
}

function userMergeTrace(user) {
  const lines = [];
  if (user.mergedInto) {
    const amount = Number(user.mergedAmount || 0);
    const amountText = amount > 0 ? ` · ${formatNumber(amount)} 点` : '';
    lines.push(`已融合到 ${user.mergedInto}${amountText}${user.mergedAt ? ` · ${formatDate(user.mergedAt)}` : ''}`);
  }
  const mergedFrom = Array.isArray(user.mergedFrom) ? user.mergedFrom : [];
  if (mergedFrom.length) {
    const sourceText = mergedFrom
      .slice(0, 3)
      .map((entry) => entry.token)
      .filter(Boolean)
      .join('、');
    const extra = mergedFrom.length > 3 ? ` 等 ${mergedFrom.length} 个` : '';
    if (sourceText) lines.push(`融合来源 ${sourceText}${extra}`);
  }
  return lines;
}

function renderJob(job) {
  const status = jobStatusText(job.status);
  const statusClass = jobStatusClass(job.status);
  const requestedSteps = Number(job.requestedSteps || 0);
  const routedSteps = Number(job.routedSteps || 0);
  const stepText = requestedSteps && routedSteps
    ? `请求步数 ${requestedSteps} · 路由步数 ${routedSteps}`
    : '';
  const sourceText = job.source === 'direct' ? 'URL' : '网页';
  const accountText = job.accountRouteId ? `路由账号 #${job.accountRouteId}` : '路由账号 -';
  const durationText = jobDurationText(job);
  const queueText = job.status === 'queued' && job.queuePosition
    ? `排队中：第 ${job.queuePosition} / ${job.queuedCount} 个`
    : '';
  return `<article class="data-row job-row">
    <div class="row-main">
      <div class="row-heading">
        <span class="status-badge ${statusClass}">${status}</span>
        <span class="job-time">${escapeHtml(formatDate(job.createdAt))}</span>
      </div>
      <span class="step-route">${escapeHtml([sourceText, accountText, durationText].filter(Boolean).join(' · '))}</span>
      ${stepText ? `<span class="step-route">${escapeHtml(stepText)}</span>` : ''}
      ${queueText ? `<span>${escapeHtml(queueText)}</span>` : ''}
      ${job.error ? `<span class="error-line">${escapeHtml(job.error)}</span>` : ''}
    </div>
    <div class="pill">${job.cost || 0} 点</div>
  </article>`;
}

function selectedImageRows() {
  const rows = Number(el.imageRows?.value || 3);
  return [3, 5, 8].includes(rows) ? rows : 3;
}

function imagePageLimit() {
  return selectedImageRows() * imageGridColumns();
}

function imageGridColumns() {
  return Number(getComputedStyle(el.imageList).getPropertyValue('--columns')) || 1;
}

function galleryRows(images) {
  const columns = imageGridColumns();
  const rows = [];
  for (let i = 0; i < images.length; i += columns) {
    const row = images.slice(i, i + columns);
    // Proportional columns give mixed orientations the same height without cropping.
    const ratios = row.map(({ width, height }) => width > 0 && height > 0 ? width / height : 1);
    const tracks = columns === 1 ? '1fr' : Array.from({ length: columns }, (_, j) => (ratios[j] || 1) + 'fr').join(' ');
    rows.push(`<div class="gallery-row" style="grid-template-columns:${tracks}">${row.map((image, j) => renderImage(image, ratios[j])).join('')}</div>`);
  }
  return rows.join('');
}

function imageSteps(image) {
  const steps = Number(image.requestedSteps || image.routedSteps);
  const actual = Number(image.routedSteps || steps);
  return steps ? (steps === actual ? String(steps) : `${steps} → ${actual}`) : '—';
}

function imageSize(image) {
  return image.width && image.height ? `${image.width} × ${image.height}` : '—';
}

function renderImage(image, ratio) {
  const date = escapeHtml(formatDate(image.createdAt));
  return `<button class="image-card image-preview-trigger" type="button" data-image-id="${escapeHtml(image.id)}">
    <span class="gallery-thumb" style="aspect-ratio:${ratio}">
      <img src="${escapeHtml(image.imageUrl)}" alt="缓存图片预览" loading="lazy" decoding="async" />
    </span>
    <span class="image-card-body">
      <b>${escapeHtml(imageModelVersion(image.model) || image.model)}</b>
      <span>${escapeHtml(imageSize(image))}</span>
      <time title="${date}">${date.replace(/^\d{4}\//, '').replace(/:\d{2}$/, '')}</time>
    </span>
  </button>`;
}

function imageModelVersion(model) {
  const value = String(model || '');
  if (value.includes('nai-diffusion-5')) return 'V5';
  if (value.includes('nai-diffusion-4-5')) return 'V4.5';
  return '';
}

function jobStatusText(status) {
  const labels = {
    queued: '排队中',
    running: '生成中',
    done: '已完成',
    failed: '失败'
  };
  return labels[status] || status || '未知';
}

function jobStatusClass(status) {
  if (status === 'done') return 'ok';
  if (status === 'failed') return 'danger';
  if (status === 'running') return 'active';
  return 'muted';
}

function jobDurationText(job = {}) {
  const rawDuration = Number(job.durationMs);
  if (Number.isFinite(rawDuration) && rawDuration >= 0) return `耗时 ${formatDuration(rawDuration)}`;
  const started = Date.parse(job.createdAt || '');
  if (!started) return '';
  const terminal = ['done', 'failed'].includes(job.status);
  const ended = terminal ? Date.parse(job.completedAt || job.updatedAt || '') : Date.now();
  if (!ended || ended < started) return '';
  return `耗时 ${formatDuration(ended - started)}`;
}

function bindGalleryPreview() {
  const { imagePreview, galleryViewport, previewImage } = el;
  el.closeImagePreviewBtn.addEventListener('click', () => imagePreview.close());
  el.galleryPrev.addEventListener('click', () => showCacheImage(state.previewIndex - 1));
  el.galleryNext.addEventListener('click', () => showCacheImage(state.previewIndex + 1));
  el.galleryStrip.addEventListener('click', event => {
    const thumb = event.target.closest('button');
    if (thumb) showCacheImage(Number(thumb.dataset.index));
  });
  el.previewToggle.addEventListener('click', () => showImageDetails(el.previewDetails.hidden));
  el.previewZoom.addEventListener('click', () => zoomCacheImage(!galleryViewport.classList.contains('zoomed')));
  imagePreview.addEventListener('keydown', event => {
    if (event.key === 'ArrowLeft') showCacheImage(state.previewIndex - 1);
    if (event.key === 'ArrowRight') showCacheImage(state.previewIndex + 1);
  });
  imagePreview.addEventListener('cancel', event => {
    if (el.previewDetails.hidden) return;
    event.preventDefault();
    showImageDetails(false);
  });
  imagePreview.addEventListener('close', () => {
    zoomCacheImage(false);
    showImageDetails(false);
    previewImage.removeAttribute('src');
    el.galleryStrip.replaceChildren();
    el.previewTitle.textContent = '';
    state.previewImages = null;
  });

  // Swipes switch fitted images. At full size the browser handles touch panning.
  let start, moved;
  galleryViewport.addEventListener('pointerdown', event => {
    start = event.isPrimary ? { x: event.clientX, y: event.clientY } : null;
    moved = false;
  });
  galleryViewport.addEventListener('pointermove', event => {
    if (!start || !event.buttons || event.pointerType !== 'mouse' || !galleryViewport.classList.contains('zoomed')) return;
    moved = true;
    galleryViewport.scrollBy(-event.movementX, -event.movementY);
  });
  galleryViewport.addEventListener('pointerup', event => {
    if (!start || event.pointerType === 'mouse' || galleryViewport.classList.contains('zoomed')) return;
    const dx = event.clientX - start.x;
    if (Math.abs(dx) < 48 || Math.abs(dx) < Math.abs(event.clientY - start.y)) return;
    moved = true;
    showCacheImage(state.previewIndex - Math.sign(dx));
  });
  galleryViewport.addEventListener('click', event => {
    if (moved) return;
    if (!el.previewDetails.hidden && window.matchMedia('(max-width: 820px)').matches) showImageDetails(false);
    else if (event.target === previewImage) zoomCacheImage(!galleryViewport.classList.contains('zoomed'), event);
    else imagePreview.close();
  });
}

function showImageDetails(visible) {
  el.previewDetails.hidden = !visible;
  el.previewToggle.setAttribute('aria-expanded', String(visible));
}

function zoomCacheImage(zoomed, event) {
  const { galleryViewport: viewport, previewImage: img } = el;
  if (zoomed && !img.naturalWidth) return;
  const x = event ? event.offsetX / img.width : 0.5;
  const y = event ? event.offsetY / img.height : 0.5;
  const width = zoomed ? Math.max(img.naturalWidth, img.width * 2) : 0;
  viewport.classList.toggle('zoomed', zoomed);
  el.previewZoom.setAttribute('aria-pressed', String(zoomed));
  el.previewZoom.setAttribute('aria-label', zoomed ? '还原图片' : '放大图片');
  if (!zoomed) {
    img.style.removeProperty('width');
    return;
  }
  img.style.width = width + 'px';
  viewport.scrollTo(img.width * x - viewport.clientWidth / 2, img.height * y - viewport.clientHeight / 2);
}

function handleImagePreview(event) {
  const trigger = event.target.closest('.image-preview-trigger');
  if (!trigger) return;
  const index = state.images.findIndex(item => String(item.id) === trigger.dataset.imageId);
  if (index < 0) return;
  state.previewImages = state.images;
  el.galleryStrip.innerHTML = state.previewImages.map((image, i) =>
    `<button type="button" data-index="${i}" aria-label="第 ${i + 1} 张"><img src="${escapeHtml(image.imageUrl)}" alt="" loading="lazy" /></button>`).join('');
  el.imagePreview.showModal();
  showCacheImage(index);
}

function showCacheImage(index) {
  const image = state.previewImages?.[index];
  if (!image) return;
  state.previewIndex = index;
  zoomCacheImage(false);
  el.previewSummary.textContent = [imageModelVersion(image.model), imageSize(image)].filter(Boolean).join(' · ');
  el.previewImage.src = image.imageUrl;
  el.previewTitle.textContent = image.prompt || '—';
  el.previewCount.textContent = `${index + 1} / ${state.previewImages.length}`;
  el.galleryStrip.querySelector('[aria-current]')?.removeAttribute('aria-current');
  const current = el.galleryStrip.children[index];
  current.setAttribute('aria-current', 'true');
  current.scrollIntoView({ block: 'nearest', inline: 'center' });
  el.galleryPrev.disabled = index === 0;
  el.galleryNext.disabled = index === state.previewImages.length - 1;
  const fields = [
    ['尺寸', imageSize(image)], ['模型', image.model], ['步数', imageSteps(image)],
    ['密钥', image.token], ['生成时间', formatDate(image.createdAt)]
  ];
  el.previewInfo.innerHTML = fields.map(([label, value]) =>
    `<dt>${label}</dt><dd>${escapeHtml(value || '—')}</dd>`).join('');
  el.previewDetails.scrollTop = 0;
}

function filteredUsers(users) {
  const q = el.userSearch.value.trim().toLowerCase();
  if (!q) return users;
  return users.filter((user) => userSearchValues(user)
    .some((value) => String(value || '').toLowerCase().includes(q)));
}

function userSearchValues(user) {
  const mergedFrom = Array.isArray(user.mergedFrom) ? user.mergedFrom : [];
  return [
    user.token,
    user.note,
    user.sourceCard,
    user.id,
    user.mergedInto,
    user.mergedAt,
    user.mergedAmount,
    ...mergedFrom.flatMap((entry) => [entry.token, entry.at, entry.amount])
  ];
}

function visibleUsers(users) {
  return filteredUsers(users).slice(0, userRenderLimit);
}

function handleUserSelection(event) {
  if (!event.target.classList.contains('user-select')) return;
  toggleSelection(state.selectedUsers, event.target.value, event.target.checked);
  syncSelectionControls();
}

function handleAccountSelection(event) {
  if (!event.target.classList.contains('account-select')) return;
  toggleSelection(state.selectedAccounts, event.target.value, event.target.checked);
  syncSelectionControls();
}

function handleAccountAction(event) {
  const testButton = event.target.closest('.account-test-btn');
  if (!testButton) return;
  event.preventDefault();
  event.stopPropagation();
  testAccount(testButton.dataset.accountId);
}

function toggleAllUsers() {
  const users = visibleUsers(state.summary?.users || []);
  if (el.selectAllUsers.checked) users.forEach((user) => state.selectedUsers.add(user.id));
  else users.forEach((user) => state.selectedUsers.delete(user.id));
  el.userList.querySelectorAll('.user-select').forEach(box => { box.checked = el.selectAllUsers.checked; });
}

function toggleAllAccounts() {
  const accounts = state.summary?.accounts || [];
  state.selectedAccounts = el.selectAllAccounts.checked ? new Set(accounts.map((account) => account.id)) : new Set();
  el.accountList.querySelectorAll('.account-select').forEach(box => { box.checked = el.selectAllAccounts.checked; });
}

function toggleSelection(set, value, checked) {
  if (checked) set.add(value);
  else set.delete(value);
}

function pruneSelections() {
  const userIds = new Set((state.summary?.users || []).map((user) => user.id));
  const accountIds = new Set((state.summary?.accounts || []).map((account) => account.id));
  state.selectedUsers.forEach((id) => {
    if (!userIds.has(id)) state.selectedUsers.delete(id);
  });
  state.selectedAccounts.forEach((id) => {
    if (!accountIds.has(id)) state.selectedAccounts.delete(id);
  });
}

function syncSelectionControls() {
  if (state.view === 'users') {
    const users = visibleUsers(state.summary?.users || []);
    el.selectAllUsers.checked = users.length > 0 && users.every(user => state.selectedUsers.has(user.id));
  } else if (state.view === 'accounts') {
    const accounts = state.summary?.accounts || [];
    el.selectAllAccounts.checked = accounts.length > 0 && accounts.every(account => state.selectedAccounts.has(account.id));
  }
}

async function api(path, options = {}) {
  if (options.admin && !state.adminToken) {
    throw new Error('请先输入 Admin Token');
  }
  const headers = {};
  if (options.body) headers['content-type'] = 'application/json';
  if (options.admin) headers['x-admin-token'] = state.adminToken;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(options.timeoutMs || 20000));
  try {
    const response = await fetch(path, {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const error = new Error(payload.error || `HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return payload;
  } catch (error) {
    throw normalizeNetworkError(error);
  } finally {
    clearTimeout(timer);
  }
}

function normalizeNetworkError(error) {
  if (error?.name === 'AbortError') return new Error('连接后台超时，请刷新后重试');
  if (/Failed to fetch|NetworkError/i.test(String(error?.message || ''))) return new Error('连接不到后台服务，请检查部署状态');
  return error;
}

function normalizeErrorMessage(error) {
  const message = String(error?.message || error || '');
  if (message === 'admin token required.') return '请先输入 Admin Token';
  if (message === 'invalid token.') return 'Admin Token 不正确';
  return message;
}

function downloadJson(filename, data) {
  const blob = new Blob([`${JSON.stringify(data, null, 2)}\n`], { type: 'application/json' });
  downloadBlob(filename, blob);
}

function downloadText(filename, text) {
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  downloadBlob(filename, blob);
}

function downloadBlob(filename, blob) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(url);
}

function debounce(fn, wait) {
  let timer = null;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), wait);
  };
}

function dateStamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

function formatDate(value) {
  if (!value) return '';
  return new Date(value).toLocaleString('zh-CN', { hour12: false });
}

function formatBeijingDate(value) {
  if (!value) return '';
  return new Date(value).toLocaleString('zh-CN', { timeZone: 'Asia/Shanghai', hour12: false });
}

function formatDuration(value) {
  const ms = Math.max(0, Number(value || 0));
  if (ms < 1000) return `${ms}ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(seconds < 10 ? 1 : 0)}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `${minutes}m ${rest}s`;
}

function formatPercent(value) {
  return (Number(value || 0) * 100).toFixed(2);
}

function formatGenerationSpeed(stats = {}) {
  return ['v45', 'v5'].map((version) => {
    const item = stats?.[version] || {};
    const seconds = Number(item.seconds);
    return Number(item.count || 0) > 0 && Number.isFinite(seconds) ? seconds.toFixed(1) : '-';
  }).join(' / ');
}

function formatNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? numberFormat.format(number) : '-';
}

function accountTierText(account = {}) {
  if (account.quotaTierText) return account.quotaTierText;
  const tier = account.quotaTier;
  if (tier === null || tier === undefined || tier === '') return '会员未查询';
  const value = Number(tier);
  const tierNames = {
    0: '无订阅',
    1: 'Tablet 会员',
    2: 'Scroll 会员',
    3: 'Opus 会员'
  };
  if (Number.isFinite(value)) return tierNames[value] || `Tier ${value}`;
  const key = String(tier).trim().toLowerCase();
  return {
    none: '无订阅',
    paper: '无订阅',
    tablet: 'Tablet 会员',
    scroll: 'Scroll 会员',
    opus: 'Opus 会员'
  }[key] || String(tier);
}

function accountTierClass(account = {}) {
  if (account.quotaTierText) {
    const text = String(account.quotaTierText).toLowerCase();
    if (text.includes('opus')) return 'tier-opus';
    if (text.includes('scroll')) return 'tier-scroll';
    if (text.includes('tablet')) return 'tier-tablet';
    if (text.includes('无订阅')) return 'tier-free';
  }
  const tier = account.quotaTier;
  if (tier === null || tier === undefined || tier === '') return 'tier-unknown';
  const value = Number(tier);
  if (Number.isFinite(value)) {
    if (value === 3) return 'tier-opus';
    if (value === 2) return 'tier-scroll';
    if (value === 1) return 'tier-tablet';
    if (value === 0) return 'tier-free';
    return 'tier-unknown';
  }
  const key = String(tier).trim().toLowerCase();
  if (['opus'].includes(key)) return 'tier-opus';
  if (['scroll'].includes(key)) return 'tier-scroll';
  if (['tablet'].includes(key)) return 'tier-tablet';
  if (['none', 'paper', 'free', 'unsubscribed'].includes(key)) return 'tier-free';
  return 'tier-unknown';
}

function showToast(message, isError = false) {
  clearTimeout(state.toastTimer);
  el.toast.textContent = message;
  el.toast.classList.toggle('error', isError);
  el.toast.classList.add('show');
  state.toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2600);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#039;');
}

