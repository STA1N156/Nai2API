import { enhanceSelects, refreshSelect } from './select-ui.js';
import { generationPrice, sizeMap } from './generation-pricing.js';
import { baseImagePlan, referencePlan } from './reference-sizes.js';

const state = {
  settings: null,
  token: sessionStorage.getItem('nai.officialToken') || localStorage.getItem('nai.userToken') || '',
  userBalance: null,
  officialAccount: null,
  toastTimer: null,
  resultHistory: [],
  resultHistoryIndex: -1,
  previewOriginalUrl: '',
  generating: false,
  previewFeed: null,
  previewJobs: new Map(),
  generationCount: 1,
  previewScale: 1,
  previewPanX: 0,
  previewPanY: 0,
  previewDragging: false,
  previewDragged: false,
  previewLastX: 0,
  previewLastY: 0,
  lastPreviewWheelAt: 0,
  convertingPrompt: false,
  baseImage: null,
  references: []
};

const ids = [
  'balanceText',
  'tokenStatusDot',
  'userToken',
  'saveTokenBtn',
  'mergePanel',
  'toggleMergeBtn',
  'mergeToggleHint',
  'mergeFields',
  'mergeSourceToken',
  'mergeTokenBtn',
  'promptInput',
  'promptConvertBtn',
  'promptConvertModal',
  'promptConvertInput',
  'promptConvertSubmitBtn',
  'closePromptConvertBtn',
  'artistPresetInput',
  'artistInput',
  'modelInput',
  'samplerInput',
  'sizeInput',
  'stepsInput',
  'scaleInput',
  'cfgInput',
  'negativeInput',
  'baseImageFile',
  'baseImagePreview',
  'baseImageRemoveBtn',
  'img2imgStrengthInput',
  'img2imgNoiseInput',
  'referenceFile',
  'referenceList',
  'referenceNote',
  'directGenerateBtn',
  'generationCountControl',
  'copySnippetTopBtn',
  'imageFrame',
  'jobText',
  'resultPreview',
  'closeResultPreviewBtn',
  'prevResultBtn',
  'nextResultBtn',
  'resultPreviewStage',
  'resultPreviewImage',
  'parameterHelpDialog',
  'parameterHelpTitle',
  'parameterHelpText',
  'parameterHelpSource',
  'toast'
];
const el = Object.fromEntries(ids.map((id) => [id, document.querySelector(`#${id}`)]));

const maxSteps = 50;
const maxUrlSteps = 28;
const defaultSteps = 28;
const jobPollIntervalMs = 450;
const queuedPollIntervalMs = 1000;
const artistPresets = {
  fresh: {
    label: '韩漫小清新风',
    value: 'masterpiece, best quality,[[[artist:dishwasher1910]]], {{yd_(orange_maru)}}, [artist:ciloranko], [artist:sho_(sho_lwlw)], [ningen mame], soft lighting,year 2024'
  },
  comicDoujin: {
    label: '动漫同人风',
    value: 'masterpiece, best quality, very aesthetic, modern Japanese anime, official anime art, anime key visual, anime screencap, soft cel shading, soft anime coloring, smooth color transitions, natural skin tones, restrained color palette, slightly desaturated, muted colors, soft ambient lighting, gentle contrast, subtle gradients, subtle bloom, detailed anime background'
  },
  '2.5d': {
    label: '2.5D唯美风',
    value: `0.9::misaka_12003-gou ::, dino_(dinoartforame), wanke, liduke, year 2025, realistic, 4k, -2::green ::, textless version, The image is highly intricate finished drawn. Only the character's face is in anime style, but their body is in realistic style. 1.35::A highly finished photo-style artwork that has lively color, graphic texture, realistic skin surface, and lifelike flesh with little obliques::. 1.63::photorealistic::, 1.63::photo(medium)::, \\n20::best quality, absurdres, very aesthetic, detailed, masterpiece::,, very aesthetic, masterpiece, no text,`
  },
  lolita25d: {
    label: '2.5D唯美风（萝）',
    value: `20::best quality, absurdres, very aesthetic, detailed, masterpiece::, 20::highly finished::, 10::ultra detailed::, 5::masterpiece::, 5::best quality::,

2.4::kidmo::, 1.2::omone hokoma agm::, 1.1::dino, wanke, liduke::, 0.8::rurudo, mignon, artist:pottsness, artist:toosaka asagi::, 0.7::misaka_12003-gou::, 0.6::artist:chocoan, artist:ciloranko, artist:rhasta, artist:sho_sho_lwlw::, dino_(dinoartforame), agoto, akakura, 0.9::rurudo(Only body shape), mignon(Only body shape) ::

year 2025, textless version, {{petite,loli}}, Petite figure, no text, The image is highly intricate finished drawn. Only the character's face is in anime style, but their body is in realistic style. 1.35::A highly finished photo-style artwork that has graphic texture, realistic skin surface, and lifelike flesh with little obliques::, smooth line, glossy skin, realistic, 4k,

1.63::photorealistic::, 1.63::photo(medium)::, 3::simple background::, 2::depth of field::,

1.5::vivid color, lively color::, desaturated, muted tones, cinematic desaturation, pale aesthetic, silver-toned,

-2::green::, -1.5::vibrant, colorful, saturated::`
  },
  doujin: {
    label: '本子里番风',
    value: '1.4::asanagi::,{{{{{artist:asanagi}}}}},1.2::xiaoluo_xl::,1.3::Artist: misaka_12003-gou::,1.2::Artist:shexyo::,0.7::Artist:b.sa_(bbbs)::,1::Artist:qiandaiyiyu::,1.05::artist:natedecock::,1.05::artist:kunaboto::,0.75::artist:kandata_nijou::,1.05::artist:zer0.zer0 ::,1.05::artist:jasony::,0.75::misaka_12003-gou ::, dino_(dinoartforame), wanke, liduke, year 2025, realistic, 4k, -2::green ::, {textless version, The image is highly intricate finished drawn,write realistically,true to life}, 1.35::A highly finished photo-style artwork that has lively color, graphic texture, realistic skin surface, and lifelike flesh with little obliques::, 1.63::photorealistic::,3::age slider::,1.63::photo(medium)::, 2::best quality, absurdres, very aesthetic, detailed, masterpiece::,-4::Muscle definition, abs::'
  },
  galgame: {
    label: 'GalGame风',
    value: 'artist:ningen_mame,, noyu_(noyu23386566),, toosaka asagi,, location,\\n20::best quality, absurdres, very aesthetic, detailed, masterpiece::,:,, very aesthetic, masterpiece, no text,'
  }
};

const sizeOptions = Object.keys(sizeMap).map(value => ({ value }));

const paramOrder = [
  'tag',
  'token',
  'model',
  'artist',
  'size',
  'steps',
  'scale',
  'cfg',
  'sampler',
  'negative',
  'nocache',
  'noise_schedule'
];

const imageParamKeys = [
  'image',
  'strength',
  'noise',
  'ref',
  'ref_type',
  'ref_strength',
  'ref_fidelity',
  'ref_outfit'
];

const snippetParamOrder = [
  'tag',
  'token',
  'model',
  'artist',
  'size',
  'steps',
  'scale',
  'cfg',
  'sampler',
  'negative',
  'nocache',
  'noise_schedule',
  ...imageParamKeys
];

const referenceTypes = {
  character_style: '角色＋画风',
  character: '角色',
  style: '画风',
  costume: '服装'
};

const parameterHelp = {
  steps: {
    title: '迭代步数',
    text: '模型逐步完成图片的迭代次数，更多步数通常需要更久，花费更多，高步数可能会提升画面精细程度，也可能适得其反。\n\n支持 1–50 步，超过 28 步或选择 2K／4K 时，按实际分辨率、步数和模型同步官方 Anlas 价格，具体点数以“生成图片”按钮显示为准。',
    source: 'https://docs.novelai.net/en/image/stepsguidance/'
  },
  sampler: {
    title: '采样器',
    text: '决定模型如何把噪点逐步变成图片，会影响细节、质感和生成用时。不同采样器各有特点，并不是名字越复杂就越好。\n\n不熟悉时可以先用 DPM++ 2M SDE，不必频繁切换。更换采样器后，即使提示词相同，结果也可能不同。',
    source: 'https://docs.novelai.net/en/image/sampling/'
  },
  scale: {
    title: '提示词引导强度',
    text: '控制提示词对画面的影响。数值较高通常更强调提示词，但太高也可能让颜色过重、细节生硬。较低时画面通常更柔和。\n\n范围为 1–20，可以从 5–6 开始微调。它不是分辨率，也不是越高越好。',
    source: 'https://docs.novelai.net/en/image/stepsguidance/#prompt-guidance'
  },
  cfg: {
    title: '引导重缩放',
    text: '这里实际对应 CFG Rescale，和提示词引导强度不是同一个参数。它用于缓和较高引导强度可能造成的颜色过重、过饱和等问题。\n\n范围为 0–1，0 表示不启用。可以先保持 0；颜色太浓时再少量增加并对比效果。它也会改变画面观感，不是清晰度开关。',
    source: 'https://docs.novelai.net/en/image/stepsguidance/#prompt-guidance-rescale'
  }
};

await boot().catch((error) => {
  console.error(error);
  renderFrameNotice('连接服务超时，请刷新重试', true);
  showToast(normalizeFetchError(error), true);
});

async function boot() {
  populateArtistPresetOptions();
  bindEvents();
  el.userToken.value = state.token;
  updateKeyMode();
  await loadSettings();
  applyDefaults();
  updateGenerateCostLabel();
  enhanceSelects();
  updateUrlOutputs();
  if (state.token) await loadMe().catch(() => {});
}

function bindEvents() {
  document.querySelectorAll('[data-parameter-help]').forEach(button => {
    button.addEventListener('click', () => {
      const help = parameterHelp[button.dataset.parameterHelp];
      el.parameterHelpTitle.textContent = help.title;
      el.parameterHelpText.textContent = button.dataset.parameterHelp === 'steps' && usesOfficialKey()
        ? help.text.split('\n\n')[0] + '\n\n支持 1–50 步，按钮显示预计 Anlas 消耗，连接密钥后会结合会员免费额度更新。最终以 NovelAI 实际扣除为准。'
        : help.text;
      el.parameterHelpSource.href = help.source;
      el.parameterHelpDialog.showModal();
    });
  });
  el.parameterHelpDialog.addEventListener('click', event => {
    if (event.target !== el.parameterHelpDialog) return;
    const rect = el.parameterHelpDialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) el.parameterHelpDialog.close();
  });
  el.saveTokenBtn.addEventListener('click', saveToken);
  el.toggleMergeBtn.addEventListener('click', () => setMergePanelOpen(el.mergeFields.hidden));
  el.mergeTokenBtn.addEventListener('click', mergeTokenBalance);
  el.promptConvertBtn.addEventListener('click', openPromptConvert);
  el.promptConvertSubmitBtn.addEventListener('click', convertPrompt);
  el.closePromptConvertBtn.addEventListener('click', closePromptConvert);
  el.promptConvertModal.addEventListener('click', (event) => {
    if (event.target === el.promptConvertModal) closePromptConvert();
  });
  el.directGenerateBtn.addEventListener('click', startJob);
  el.generationCountControl.querySelectorAll('[data-generation-count]').forEach((button) => {
    button.addEventListener('click', () => setGenerationCount(button.dataset.generationCount));
  });
  el.copySnippetTopBtn.addEventListener('click', copySnippet);
  el.imageFrame.addEventListener('click', handleResultPreview);
  el.resultPreviewImage.addEventListener('click', toggleResultZoom);
  el.resultPreviewImage.addEventListener('pointerdown', startPreviewDrag);
  el.resultPreview.addEventListener('pointermove', movePreviewDrag);
  el.resultPreview.addEventListener('pointerup', stopPreviewDrag);
  el.resultPreview.addEventListener('pointercancel', stopPreviewDrag);
  el.resultPreview.addEventListener('pointerleave', stopPreviewDrag);
  el.resultPreview.addEventListener('wheel', handlePreviewWheel, { passive: false });
  el.closeResultPreviewBtn.addEventListener('click', closeResultPreview);
  el.prevResultBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    showResultHistory(state.resultHistoryIndex - 1);
  });
  el.nextResultBtn.addEventListener('click', (event) => {
    event.stopPropagation();
    showResultHistory(state.resultHistoryIndex + 1);
  });
  el.resultPreview.addEventListener('click', (event) => {
    if (event.target === el.resultPreview) closeResultPreview();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !el.resultPreview.classList.contains('hidden')) closeResultPreview();
    if (event.key === 'Escape' && !el.promptConvertModal.classList.contains('hidden')) closePromptConvert();
  });

  [
    el.promptInput,
    el.samplerInput,
    el.sizeInput,
    el.negativeInput
  ].forEach((input) => input.addEventListener('input', updateUrlOutputs));
  el.userToken.addEventListener('input', () => {
    if (el.userToken.value.trim() !== state.token) {
      state.userBalance = null;
      state.officialAccount = null;
      el.balanceText.textContent = '尚未连接';
      el.tokenStatusDot.classList.remove('connected');
    }
    updateKeyMode();
    updateUrlOutputs();
  });
  [el.stepsInput, el.scaleInput, el.cfgInput].forEach(input => {
    input.addEventListener('input', () => {
      updateParameterValue(input);
      if (input === el.stepsInput) populateSizeOptions();
      updateUrlOutputs();
    });
  });
  el.artistPresetInput.addEventListener('change', applyArtistPreset);
  el.modelInput.addEventListener('change', () => {
    renderReferences();
    populateSizeOptions();
    updateUrlOutputs();
    updateGenerateCostLabel();
  });
  el.sizeInput.addEventListener('change', () => {
    updateGenerateCostLabel();
  });
  el.artistInput.addEventListener('input', () => {
    syncArtistPresetSelection();
    updateUrlOutputs();
  });
  el.img2imgStrengthInput.addEventListener('input', () => {
    updateParameterValue(el.img2imgStrengthInput);
    updatePrices();
  });
  el.img2imgNoiseInput.addEventListener('input', () => updateParameterValue(el.img2imgNoiseInput));
  el.baseImageFile.addEventListener('change', addBaseImage);
  el.baseImageRemoveBtn.addEventListener('click', () => setBaseImage(null));
  el.referenceFile.addEventListener('change', addReferences);
}

function updateParameterValue(input) {
  input.nextElementSibling.value = input.value;
}

function openPromptConvert() {
  if (!state.settings?.promptApi?.configured) {
    showToast('管理员尚未配置提示词 API', true);
    return;
  }
  if (!el.userToken.value.trim()) {
    showToast('请先连接密钥', true);
    return;
  }
  el.promptConvertModal.classList.remove('hidden');
  document.documentElement.classList.add('modal-open');
  document.body.classList.add('modal-open');
  requestAnimationFrame(() => el.promptConvertInput.focus());
}

function closePromptConvert() {
  if (state.convertingPrompt) return;
  el.promptConvertModal.classList.add('hidden');
  document.documentElement.classList.remove('modal-open');
  document.body.classList.remove('modal-open');
}

async function convertPrompt() {
  const prompt = el.promptConvertInput.value.trim();
  if (!prompt) {
    showToast('请先输入中文画面描述', true);
    el.promptConvertInput.focus();
    return;
  }

  state.convertingPrompt = true;
  el.promptConvertSubmitBtn.disabled = true;
  el.promptConvertSubmitBtn.textContent = '正在转换...';
  try {
    const result = await api('/api/prompt/convert', {
      method: 'POST',
      body: { prompt, token: el.userToken.value.trim() },
      timeoutMs: 60000
    });
    el.promptInput.value = result.prompt;
    updateUrlOutputs();
    state.convertingPrompt = false;
    closePromptConvert();
    showToast('已转换为 NAI 提示词');
  } catch (error) {
    showToast(error.message, true);
  } finally {
    state.convertingPrompt = false;
    el.promptConvertSubmitBtn.disabled = false;
    el.promptConvertSubmitBtn.textContent = '转换并填入';
  }
}

function populateArtistPresetOptions() {
  const options = Object.entries(artistPresets)
    .map(([value, preset]) => `<option value="${value}">${preset.label}</option>`)
    .join('');
  el.artistPresetInput.innerHTML = `${options}<option value="custom">自定义</option>`;
}

function populateSizeOptions() {
  const selectedValue = el.sizeInput.value;
  el.sizeInput.innerHTML = sizeOptions
    .map((option) => `<option value="${option.value}">${option.value}（${formatGenerationCost(generationCost(option.value))}）</option>`)
    .join('');
  if (sizeOptions.some((option) => option.value === selectedValue)) el.sizeInput.value = selectedValue;
  refreshSelect(el.sizeInput);
}

async function loadSettings() {
  state.settings = await api('/api/settings');
}

function applyDefaults() {
  const defaultModel = state.settings.defaultModel || 'nai-diffusion-4-5-full';
  el.modelInput.value = ['nai-diffusion-4-5-full', 'nai-diffusion-5-full'].includes(defaultModel)
    ? defaultModel
    : 'nai-diffusion-4-5-full';
  el.artistInput.value = artistPresets['2.5d'].value;
  syncArtistPresetSelection();
  el.negativeInput.value = state.settings.defaultNegative || '';
  el.samplerInput.value = state.settings.defaults?.sampler || 'k_dpmpp_2m_sde';
  el.stepsInput.value = normalizeSteps(state.settings.defaults?.steps || defaultSteps);
  populateSizeOptions();
  el.sizeInput.value = state.settings.defaults?.size || '竖图';
  el.scaleInput.value = state.settings.defaults?.scale || 6;
  el.cfgInput.value = state.settings.defaults?.cfg || 0;
  [el.stepsInput, el.scaleInput, el.cfgInput].forEach(updateParameterValue);
}

async function saveToken() {
  try {
    state.officialAccount = null;
    state.token = el.userToken.value.trim();
    if (usesOfficialKey()) {
      sessionStorage.setItem('nai.officialToken', state.token);
    } else {
      sessionStorage.removeItem('nai.officialToken');
      localStorage.setItem('nai.userToken', state.token);
    }
    updateKeyMode();
    updateUrlOutputs();
    if (!state.token) {
      state.userBalance = null;
      el.balanceText.textContent = '尚未连接';
      el.tokenStatusDot.classList.remove('connected');
      return;
    }
    await loadMe();
  } catch (error) {
    state.userBalance = null;
    el.balanceText.textContent = '连接失败';
    el.tokenStatusDot.classList.remove('connected');
    showToast(error.message, true);
  }
}

async function loadMe() {
  if (!state.token) return;
  const token = state.token;
  const user = await api('/api/me', { token });
  if (state.token !== token || el.userToken.value.trim() !== token) return;
  state.officialAccount = user.authMode === 'official' ? user : null;
  state.userBalance = user.authMode === 'official' ? null : Number(user.balance);
  el.balanceText.textContent = user.authMode === 'official'
    ? `Anlas: ${user.anlas ?? '未知'}点 · V5 剩余 ${user.v5RemainingPercent == null ? '未知' : `${user.v5RemainingPercent}%`} · ${user.membership}`
    : `${user.balance} 点可用`;
  el.tokenStatusDot.classList.add('connected');
  populateSizeOptions();
  updateUrlOutputs();
}

async function mergeTokenBalance() {
  const targetToken = el.userToken.value.trim();
  const sourceToken = el.mergeSourceToken.value.trim();
  if (targetToken.startsWith('pst-') || sourceToken.startsWith('pst-')) {
    showToast('官方密钥不支持站内额度融合', true);
    return;
  }
  if (!targetToken) {
    showToast('请先输入需要保留额度的密钥', true);
    return;
  }
  if (!sourceToken) {
    showToast('请输入被融合的密钥', true);
    return;
  }
  if (sourceToken === targetToken) {
    showToast('两个密钥不能相同', true);
    return;
  }

  el.mergeTokenBtn.disabled = true;
  el.mergeTokenBtn.textContent = '融合中...';
  try {
    const result = await api('/api/me/merge', {
      method: 'POST',
      timeoutMs: 20000,
      body: { token: sourceToken, targetToken }
    });
    state.token = result.target.token;
    state.userBalance = Number(result.target.balance);
    el.userToken.value = state.token;
    el.mergeSourceToken.value = '';
    setMergePanelOpen(false);
    localStorage.setItem('nai.userToken', state.token);
    el.balanceText.textContent = `${result.target.balance} 点可用`;
    el.tokenStatusDot.classList.add('connected');
    updateUrlOutputs();
    showToast(`已融合 ${result.amount} 点额度`);
  } catch (error) {
    showToast(error.message, true);
  } finally {
    el.mergeTokenBtn.disabled = false;
    el.mergeTokenBtn.textContent = '确认融合';
  }
}

function setMergePanelOpen(isOpen) {
  el.mergeFields.hidden = !isOpen;
  el.mergePanel.classList.toggle('open', isOpen);
  el.toggleMergeBtn.setAttribute('aria-expanded', String(isOpen));
}

function updatePrices() {
  populateSizeOptions();
  updateUrlOutputs();
}

async function readImageFile(file) {
  try {
    return { bitmap: await createImageBitmap(file), url: URL.createObjectURL(file), ids: {} };
  } catch {
    showToast('图片读取失败', true);
    return null;
  }
}

async function addBaseImage() {
  const file = el.baseImageFile.files[0];
  el.baseImageFile.value = '';
  const image = file && await readImageFile(file);
  if (image) setBaseImage(image);
}

function setBaseImage(image) {
  if (state.baseImage) URL.revokeObjectURL(state.baseImage.url);
  state.baseImage = image;
  el.baseImagePreview.hidden = !image;
  if (image) el.baseImagePreview.querySelector('img').src = image.url;
  updatePrices();
}

async function addReferences() {
  const files = [...el.referenceFile.files];
  el.referenceFile.value = '';
  for (const file of files) {
    if (state.references.length >= 4) {
      showToast('最多 4 张参考图', true);
      break;
    }
    const image = await readImageFile(file);
    if (image) state.references.push({ ...image, type: 'character_style', strength: 1, fidelity: 1, outfit: true });
  }
  renderReferences();
  updatePrices();
}

function setReferenceType(reference, type) {
  reference.type = type;
  reference.outfit = type === 'character_style';
}

function renderReferences() {
  const v5 = el.modelInput.value.startsWith('nai-diffusion-5');
  el.referenceList.replaceChildren(...state.references.map((reference) => {
    if (!v5 && reference.type === 'costume') setReferenceType(reference, 'character_style');
    if (!v5) reference.strength = Math.min(Math.max(reference.strength, 0), 1);
    return referenceRow(reference, v5);
  }));
}

function referenceRange(key, label, min, max, value) {
  return `<div class="parameter-field">
    <div class="parameter-label"><label>${label}</label></div>
    <div class="parameter-range">
      <input data-key="${key}" type="range" min="${min}" max="${max}" step="0.05" value="${value}" aria-label="${label}" />
      <output aria-hidden="true">${value}</output>
    </div>
  </div>`;
}

function referenceRow(reference, v5) {
  const row = document.createElement('div');
  row.className = 'reference-item';
  const types = Object.entries(referenceTypes).filter(([type]) => v5 || type !== 'costume');
  row.innerHTML = `<img class="input-thumb" src="${reference.url}" alt="参考图" />
    <div class="reference-fields">
      <select aria-label="参考类型">${types.map(([type, label]) => `<option value="${type}"${type === reference.type ? ' selected' : ''}>${label}</option>`).join('')}</select>
      ${referenceRange('strength', '强度', v5 ? -5 : 0, v5 ? 5 : 1, reference.strength)}
      ${v5 ? '' : referenceRange('fidelity', '保真度', 0, 1, reference.fidelity)}
      ${v5 && reference.type.startsWith('character') ? `<label class="checkline"><input type="checkbox"${reference.outfit ? ' checked' : ''} />保持同一套服装</label>` : ''}
    </div>
    <button class="ghost" type="button">移除</button>`;
  row.querySelectorAll('[data-key]').forEach((input) => input.addEventListener('input', () => {
    reference[input.dataset.key] = Number(input.value);
    updateParameterValue(input);
  }));
  row.querySelector('select').addEventListener('change', (event) => {
    setReferenceType(reference, event.target.value);
    renderReferences();
  });
  row.querySelector('[type="checkbox"]')?.addEventListener('change', (event) => {
    reference.outfit = event.target.checked;
  });
  row.lastElementChild.addEventListener('click', () => {
    URL.revokeObjectURL(reference.url);
    state.references.splice(state.references.indexOf(reference), 1);
    renderReferences();
    updatePrices();
  });
  enhanceSelects(row);
  return row;
}

async function imageInputParams() {
  const token = el.userToken.value.trim();
  const fields = {};
  if (state.baseImage) {
    const { width, height } = sizeMap[el.sizeInput.value];
    const { bitmap } = state.baseImage;
    fields.image = await uploadImageInput(state.baseImage, baseImagePlan(bitmap.width, bitmap.height, width, height), token);
    fields.strength = Number(el.img2imgStrengthInput.value);
    fields.noise = Number(el.img2imgNoiseInput.value);
  }
  if (state.references.length) {
    const v5 = el.modelInput.value.startsWith('nai-diffusion-5');
    fields.ref = await Promise.all(state.references.map((reference) =>
      uploadImageInput(reference, referencePlan(reference.bitmap.width, reference.bitmap.height, v5), token)));
    fields.ref_type = state.references.map((reference) => reference.type);
    fields.ref_strength = state.references.map((reference) => reference.strength);
    if (v5) fields.ref_outfit = state.references.map((reference) => Number(reference.outfit));
    else fields.ref_fidelity = state.references.map((reference) => reference.fidelity);
  }
  return fields;
}

async function uploadImageInput(item, plan, token) {
  // The same plan always draws the same pixels, so its id is reused.
  const key = JSON.stringify(plan);
  if (!item.ids[key]) {
    const canvas = document.createElement('canvas');
    canvas.width = plan.width;
    canvas.height = plan.height;
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    if (plan.background) {
      context.fillStyle = plan.background;
      context.fillRect(0, 0, plan.width, plan.height);
    }
    context.drawImage(item.bitmap, plan.dx, plan.dy, plan.dw, plan.dh);
    const body = { token, image: canvas.toDataURL('image/png') };
    item.ids[key] = (await api('/api/inputs', {
      method: 'POST',
      body,
      timeoutMs: 60000
    })).id;
  }
  return item.ids[key];
}

function collectParams() {
  return {
    token: el.userToken.value.trim(),
    tag: el.promptInput.value.trim(),
    model: el.modelInput.value,
    artist: el.artistInput.value.trim(),
    size: el.sizeInput.value,
    steps: normalizeSteps(el.stepsInput.value),
    scale: el.scaleInput.value,
    cfg: el.cfgInput.value,
    sampler: el.samplerInput.value,
    negative: el.negativeInput.value.trim(),
    nocache: '1',
    noise_schedule: 'karras',
    cost: generationCost()
  };
}

function normalizeSteps(value) {
  const steps = Number(value);
  if (!Number.isFinite(steps)) return defaultSteps;
  return Math.max(1, Math.min(maxSteps, Math.floor(steps)));
}

function buildGenerateUrl(overrides = {}) {
  const values = clampUrlParams({ ...collectParams(), ...overrides });
  const params = new URLSearchParams();
  paramOrder.forEach((key) => {
    const value = values[key];
    if (value !== undefined && value !== '') params.set(key, value);
  });
  return `${location.origin}/generate?${params.toString()}`;
}

function readableQueryValue(value) {
  return String(value)
    .replace(/\r?\n/g, '\\n')
    .replace(/&/g, '%26')
    .replace(/=/g, '%3D')
    .replace(/#/g, '%23')
    .replace(/"/g, '%22')
    .replace(/</g, '%3C')
    .replace(/>/g, '%3E');
}

function buildReadableGenerateUrl(overrides = {}) {
  const values = clampUrlParams({ ...collectParams(), nocache: '0', ...overrides });
  const query = snippetParamOrder
    .filter((key) => values[key] !== undefined && values[key] !== '')
    .map((key) => `${key}=${readableQueryValue(values[key])}`)
    .join('&');
  return `${location.origin}/generate?${query}`;
}

function clampUrlParams(values) {
  return {
    ...values,
    steps: Math.min(maxUrlSteps, normalizeSteps(values.steps))
  };
}

function buildSnippet(fields = {}) {
  const url = buildReadableGenerateUrl({ token: collectParams().token || 'STA1N-XXXXXX', tag: '$1', ...fields });
  return `<div style="width: auto; height: auto; max-width: 100%; box-sizing: border-box; padding: 2px; border: 1px solid rgba(255,255,255,0.58); background: rgba(255,255,255,0.32); position: relative; border-radius: 12px; overflow: hidden; display: inline-flex; justify-content: center; align-items: center; box-shadow: 0 4px 14px rgba(148,163,184,0.06);"><img src="${url}"  alt="生成图片" style="max-width: 100%; height: auto; width: auto; display: block; object-fit: contain; border-radius: 9px; transition: transform 0.3s ease;"></div>`;
}

async function copySnippet() {
  let fields;
  try {
    fields = await imageInputParams();
  } catch (error) {
    showToast(error.message, true);
    return;
  }
  await copyText(buildSnippet(fields), '嵌入代码已复制');
}

function updateUrlOutputs() {
  // The embed code is generated on demand for the copy button.
  if (!state.generating) updateGenerateCostLabel();
}

async function directGenerate() {
  if (state.generating) return;
  setGenerateBusy(true);
  updateUrlOutputs();
  renderLoadingFrame();
  const img = new Image();
  img.alt = '生成图片';
  img.onload = async () => {
    await renderResultImage(img.src);
    await loadMe().catch(() => {});
    showToast('图片已生成');
    setGenerateBusy(false);
  };
  img.onerror = () => {
    renderFrameNotice('图片加载失败', true);
    showToast('图片加载失败', true);
    setGenerateBusy(false);
  };
  img.src = `${buildGenerateUrl()}&t=${Date.now()}`;
}

async function startJob() {
  if (state.generating) return;
  const currentToken = el.userToken.value.trim();
  if (!usesOfficialKey() && state.token === currentToken && Number.isFinite(state.userBalance) && state.userBalance < totalGenerationCost()) {
    showToast(`当前额度不足，需要 ${totalGenerationCost()} 点`, true);
    return;
  }
  if (state.generationCount > 1) {
    await startBatchJobs(state.generationCount);
    return;
  }
  setGenerateBusy(true);
  renderLoadingFrame();
  try {
    const params = collectParams();
    Object.assign(params, await imageInputParams());
    startPreviewFeed(params.token);
    const job = await api('/api/web/jobs', {
      method: 'POST',
      body: jobRequestBody(params)
    });
    state.previewJobs.set(job.id, null);
    el.jobText.textContent = jobStatusText(job);
    updateLoadingStatus(job);
    loadMe().catch(() => {});
    await pollJob(job.id, params.token);
  } catch (error) {
    renderFrameNotice('生成失败', true);
    setGenerateBusy(false);
    showToast(error.message, true);
  }
}

async function startBatchJobs(count) {
  setGenerateBusy(true);
  renderBatchLoading(count);
  const params = collectParams();
  try {
    Object.assign(params, await imageInputParams());
  } catch (error) {
    renderFrameNotice('生成失败', true);
    setGenerateBusy(false);
    showToast(error.message, true);
    return;
  }
  startPreviewFeed(params.token);
  const results = await Promise.allSettled(
    Array.from({ length: count }, (_, index) => runBatchJob(index, params))
  );
  const completed = results.filter((result) => result.status === 'fulfilled').length;
  const failed = count - completed;
  el.imageFrame.classList.remove('loading');
  el.imageFrame.classList.add('result-ready', 'batch-ready');
  el.jobText.textContent = failed ? `${completed} 张完成 · ${failed} 张失败` : `${completed} 张已完成`;
  await loadMe().catch(() => {});
  setGenerateBusy(false);
  showToast(failed ? `${completed} 张生成成功，${failed} 张失败` : `${completed} 张图片已生成`, failed > 0);
}

async function runBatchJob(index, params) {
  let jobId;
  try {
    updateBatchCard(index, '正在提交', 0);
    const job = await api('/api/web/jobs', {
      method: 'POST',
      body: jobRequestBody(params)
    });
    jobId = job.id;
    state.previewJobs.set(job.id, index);
    updateBatchJobStatus(index, job);
    return await pollBatchJob(job.id, index, params.token);
  } catch (error) {
    renderBatchError(index, error.message || '生成失败');
    throw error;
  } finally {
    state.previewJobs.delete(jobId);
  }
}

async function pollBatchJob(id, index, token) {
  while (state.generating) {
    let job;
    try {
      job = await api(`/api/jobs/${id}`, { token });
    } catch (error) {
      if (!error.status || error.status >= 500) {
        updateBatchCard(index, '连接重试中');
        await wait(jobPollIntervalMs);
        continue;
      }
      throw error;
    }

    updateBatchJobStatus(index, job);
    if (job.status === 'done') {
      await renderBatchImage(index, job.imageUrl);
      return job.imageUrl;
    }
    if (job.status === 'failed') throw new Error(job.error || '任务失败');
    await wait(job.status === 'queued' ? queuedPollIntervalMs : jobPollIntervalMs);
  }
  throw new Error('生成已停止');
}

function jobRequestBody(params) {
  return {
    token: params.token,
    tag: params.tag,
    model: params.model,
    artist: params.artist,
    size: params.size,
    cost: params.cost,
    steps: Number(params.steps),
    scale: Number(params.scale),
    cfg: Number(params.cfg),
    sampler: params.sampler,
    negative: params.negative,
    nocache: '1',
    noise_schedule: params.noise_schedule,
    ...Object.fromEntries(imageParamKeys.filter((key) => params[key] !== undefined).map((key) => [key, params[key]]))
  };
}

async function pollJob(id, token) {
  // One request at a time: an older response must never overwrite a newer state.
  while (state.generating) {
    let job;
    try {
      job = await api(`/api/jobs/${id}`, { token });
    } catch (error) {
      if (!error.status || error.status >= 500) {
        el.jobText.textContent = '连接重试中';
        await wait(queuedPollIntervalMs);
        continue;
      }
      throw error;
    }
    el.jobText.textContent = jobStatusText(job);
    updateLoadingStatus(job);
    if (job.status === 'done') {
      await renderResultImage(job.imageUrl);
      await loadMe().catch(() => {});
      showToast('图片已生成');
      setGenerateBusy(false);
      return;
    }
    if (job.status === 'failed') throw new Error(job.error || '任务失败');
    await wait(job.status === 'queued' ? queuedPollIntervalMs : jobPollIntervalMs);
  }
}

function renderLoadingFrame() {
  closeResultPreview();
  el.jobText.textContent = '生成中';
  el.imageFrame.classList.remove('result-ready', 'batch-ready', 'batch-mode', 'batch-landscape', 'has-generation-preview');
  el.imageFrame.classList.add('loading');
  el.imageFrame.innerHTML = `${previewMarkup()}<div class="loading-state" role="status" aria-live="polite">
    <div class="loading-orbit" aria-hidden="true"></div>
    <strong>正在生成图片</strong>
    <p id="loadingStatusText">任务已提交，正在分配账号</p>
    <div id="generationStream" class="generation-stream-panel" role="progressbar" aria-label="NovelAI 生成进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" hidden>
      <div class="generation-stream-track">
        <span id="generationStreamBar"></span>
      </div>
    </div>
    <div class="loading-steps" aria-hidden="true">
      <span class="active current">提交任务</span>
      <span>路由账号</span>
      <span>等待成图</span>
    </div>
  </div>`;
}

function renderBatchLoading(count) {
  closeResultPreview();
  el.jobText.textContent = `0 / ${count} 完成`;
  el.imageFrame.classList.remove('result-ready', 'batch-ready', 'has-generation-preview');
  el.imageFrame.classList.add('loading', 'batch-mode');
  el.imageFrame.classList.toggle('batch-landscape', el.sizeInput.value.includes('横图'));
  el.imageFrame.innerHTML = `<div class="batch-result-grid" aria-live="polite">
    ${Array.from({ length: count }, (_, index) => `<article class="batch-result-card is-loading" data-batch-index="${index}">
      ${previewMarkup()}
      <div class="batch-card-state">
        <div class="batch-card-orbit" aria-hidden="true"></div>
        <strong class="batch-card-number">${String(index + 1).padStart(2, '0')}</strong>
        <span class="batch-card-status">等待提交</span>
        <div class="batch-card-progress" role="progressbar" aria-label="图片 ${index + 1} 生成进度" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"><span></span></div>
      </div>
    </article>`).join('')}
  </div>`;
}

function updateBatchJobStatus(index, job) {
  if (job.status === 'queued') {
    clearLivePreview(el.imageFrame.querySelector(`[data-batch-index="${index}"]`));
    const position = Number(job.queuePosition || 0);
    const total = Number(job.queuedCount || 0);
    updateBatchCard(index, position && total ? `排队中 · ${position} / ${total}` : '等待可用账号', 0);
    return;
  }
  if (job.status === 'running') {
    updateBatchCard(index, '', clampGenerationPercent(job.generationProgress?.percent));
  } else if (job.status === 'done') {
    updateBatchCard(index, '', 100);
  }
}

function updateBatchCard(index, status, progress) {
  const card = el.imageFrame.querySelector(`[data-batch-index="${index}"]`);
  if (!card) return;
  const statusText = card.querySelector('.batch-card-status');
  const progressBar = card.querySelector('.batch-card-progress');
  const bar = progressBar?.querySelector('span');
  if (statusText) statusText.textContent = status;
  if (progress !== undefined) {
    const previous = card.classList.contains('has-generation-preview') ? Number(progressBar?.getAttribute('aria-valuenow') || 0) : 0;
    const percent = Math.round(Math.max(previous, clampGenerationPercent(progress)));
    if (bar) bar.style.width = `${percent}%`;
    if (progressBar) progressBar.setAttribute('aria-valuenow', String(percent));
  }
}

async function renderBatchImage(index, src) {
  const card = el.imageFrame.querySelector(`[data-batch-index="${index}"]`);
  if (!card) return;
  await replaceGenerationImage(card, src, index);
  pushResultHistory(src);
  card.className = 'batch-result-card is-done';
  updateBatchCompletedText();
}

function renderBatchError(index, message) {
  const card = el.imageFrame.querySelector(`[data-batch-index="${index}"]`);
  if (!card) return;
  card.className = 'batch-result-card is-failed';
  card.innerHTML = `<div class="batch-card-error"><strong class="batch-card-number">${String(index + 1).padStart(2, '0')}</strong><span></span></div>`;
  card.querySelector('.batch-card-error span').textContent = message;
}

function updateBatchCompletedText() {
  const total = el.imageFrame.querySelectorAll('.batch-result-card').length;
  const completed = el.imageFrame.querySelectorAll('.batch-result-card.is-done').length;
  el.jobText.textContent = `${completed} / ${total} 完成`;
}

function updateLoadingStatus(job) {
  const target = document.querySelector('#loadingStatusText');
  if (!target) return;
  if (job.status === 'queued') {
    clearLivePreview(el.imageFrame);
    target.textContent = queueLoadingText(job.queuePosition, job.queuedCount);
    setGenerationStreamProgress(null, false);
    setLoadingStep(1);
    return;
  }
  if (job.status === 'running') {
    target.textContent = job.generationProgress?.percent > 0 ? 'NovelAI 正在生成' : '账号已分配，正在等待 NovelAI 响应';
    setGenerationStreamProgress(job.generationProgress, true);
    setLoadingStep(2);
    return;
  }
  if (job.status === 'done') {
    target.textContent = '生成完成，正在载入图片';
    setGenerationStreamProgress({ percent: 100 }, true);
  }
}

function applyArtistPreset() {
  const preset = artistPresets[el.artistPresetInput.value];
  if (preset) {
    el.artistInput.value = preset.value;
    setArtistInputLocked(true);
  } else {
    el.artistInput.value = '';
    setArtistInputLocked(false);
    el.artistInput.closest('details').open = true;
  }
  updateUrlOutputs();
}

function syncArtistPresetSelection() {
  const current = el.artistInput.value;
  const found = Object.entries(artistPresets).find(([, preset]) => preset.value === current);
  el.artistPresetInput.value = found ? found[0] : 'custom';
  setArtistInputLocked(Boolean(found));
}

function setArtistInputLocked(isLocked) {
  el.artistInput.readOnly = isLocked;
  el.artistInput.classList.toggle('locked', isLocked);
}

function setLoadingStep(activeIndex) {
  document.querySelectorAll('.loading-steps span').forEach((item, index) => {
    item.classList.toggle('active', index <= activeIndex);
    item.classList.toggle('current', index === activeIndex);
  });
}

function setGenerationStreamProgress(progress = null, isVisible = true) {
  const stream = document.querySelector('#generationStream');
  if (!stream) return;
  stream.hidden = !isVisible;
  const previous = isVisible && el.imageFrame.classList.contains('has-generation-preview') ? Number(stream.getAttribute('aria-valuenow') || 0) : 0;
  const percent = Math.max(previous, clampGenerationPercent(progress?.percent));
  const bar = document.querySelector('#generationStreamBar');
  const roundedPercent = Math.round(isVisible ? percent : 0);
  if (bar) bar.style.width = `${isVisible ? percent : 0}%`;
  stream.setAttribute('aria-valuenow', String(roundedPercent));
}

function clampGenerationPercent(value) {
  const number = Number(value || 0);
  if (!Number.isFinite(number)) return 0;
  return Math.max(0, Math.min(100, number));
}

function renderFrameNotice(message, isError = false) {
  el.imageFrame.classList.remove('result-ready', 'loading', 'batch-ready', 'batch-mode', 'batch-landscape', 'has-generation-preview');
  el.imageFrame.innerHTML = `<span class="${isError ? 'frame-error' : ''}">${message}</span>`;
}

async function renderResultImage(src) {
  await replaceGenerationImage(el.imageFrame, src);
  pushResultHistory(src);
  el.imageFrame.classList.remove('loading', 'batch-ready', 'batch-mode', 'batch-landscape', 'has-generation-preview');
  el.imageFrame.classList.add('result-ready');
}

async function replaceGenerationImage(target, src, index = null) {
  // Keep the current preview and its progress bar until the final pixels are ready.
  const image = await preloadImage(src);
  const button = document.createElement('button');
  button.type = 'button';
  button.className = `result-image-button${index === null ? '' : ' batch-image-button'}`;
  button.setAttribute('aria-label', index === null ? '放大预览生成图片' : `放大预览图片 ${index + 1}`);
  image.alt = index === null ? '生成图片' : `生成图片 ${index + 1}`;
  button.append(image);
  if (index !== null) {
    const badge = document.createElement('span');
    badge.className = 'batch-image-index';
    badge.textContent = String(index + 1).padStart(2, '0');
    button.append(badge);
  }
  if (target.classList.contains('has-generation-preview')) {
    target.classList.add('finishing-generation');
    button.classList.add('from-generation-preview');
    target.append(button);
    const animation = button.animate([{ opacity: 0 }, { opacity: 1 }], {
      duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 180,
      easing: 'ease-out'
    });
    await animation.finished.catch(() => {});
  }
  target.replaceChildren(button);
  target.classList.remove('finishing-generation');
}

function handleResultPreview(event) {
  const image = event.target.closest('.result-image-button img');
  if (!image) return;
  const src = normalizeResultUrl(image.currentSrc || image.src);
  let index = state.resultHistory.indexOf(src);
  if (index < 0) {
    pushResultHistory(src);
    index = state.resultHistoryIndex;
  }
  openResultPreview(index);
}

function pushResultHistory(src) {
  if (!src) return;
  const normalizedSrc = normalizeResultUrl(src);
  const existingIndex = state.resultHistory.indexOf(normalizedSrc);
  if (existingIndex >= 0) {
    state.resultHistoryIndex = existingIndex;
    return;
  }
  state.resultHistory.push(normalizedSrc);
  state.resultHistoryIndex = state.resultHistory.length - 1;
}

function normalizeResultUrl(src) {
  try {
    return new URL(String(src || ''), location.href).href;
  } catch {
    return String(src || '');
  }
}

function openResultPreview(index = state.resultHistoryIndex) {
  if (!state.resultHistory.length) return;
  showResultHistory(index);
  el.resultPreview.classList.remove('hidden');
  el.resultPreview.setAttribute('aria-hidden', 'false');
  document.documentElement.classList.add('modal-open');
  document.body.classList.add('modal-open');
}

function showResultHistory(index) {
  if (!state.resultHistory.length) return;
  state.resultHistoryIndex = Math.max(0, Math.min(state.resultHistory.length - 1, Number(index || 0)));
  state.previewOriginalUrl = state.resultHistory[state.resultHistoryIndex];
  el.resultPreviewImage.src = state.previewOriginalUrl;
  setPreviewScale(1);
  updateResultHistoryNav();
}

function updateResultHistoryNav() {
  const hasMultiple = state.resultHistory.length > 1;
  el.prevResultBtn.hidden = !hasMultiple;
  el.nextResultBtn.hidden = !hasMultiple;
  el.prevResultBtn.disabled = state.resultHistoryIndex <= 0;
  el.nextResultBtn.disabled = state.resultHistoryIndex >= state.resultHistory.length - 1;
}

function preloadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => image.decode().then(() => resolve(image), reject);
    image.onerror = () => reject(new Error('图片加载失败'));
    image.src = src;
  });
}

function toggleResultZoom(event) {
  event.stopPropagation();
  if (state.previewDragged) {
    state.previewDragged = false;
    return;
  }
  setPreviewScale(state.previewScale > 1 ? 1 : (isCoarsePointer() ? 1.55 : 1.75));
}

function handlePreviewWheel(event) {
  if (isCoarsePointer() || el.resultPreview.classList.contains('hidden')) return;
  event.preventDefault();
  const now = performance.now();
  if (now - state.lastPreviewWheelAt < 22) return;
  state.lastPreviewWheelAt = now;
  const delta = Math.max(-120, Math.min(120, event.deltaY));
  const nextScale = state.previewScale * Math.exp(-delta * 0.0012);
  setPreviewScale(nextScale);
}

function setPreviewScale(value) {
  const scale = Math.max(1, Math.min(3.5, Number(value) || 1));
  state.previewScale = scale;
  el.resultPreview.classList.toggle('zoomed', scale > 1.01);
  el.resultPreviewImage.classList.toggle('zoomed', scale > 1.01);
  el.resultPreviewImage.style.setProperty('--preview-scale', String(scale));
  if (scale <= 1.01) {
    state.previewPanX = 0;
    state.previewPanY = 0;
  }
  applyPreviewTransform();
}

function startPreviewDrag(event) {
  if (state.previewScale <= 1.01 || isCoarsePointer()) return;
  event.preventDefault();
  state.previewDragging = true;
  state.previewDragged = false;
  state.previewLastX = event.clientX;
  state.previewLastY = event.clientY;
  el.resultPreviewImage.setPointerCapture?.(event.pointerId);
}

function movePreviewDrag(event) {
  if (!state.previewDragging) return;
  event.preventDefault();
  const dx = event.clientX - state.previewLastX;
  const dy = event.clientY - state.previewLastY;
  if (Math.abs(dx) + Math.abs(dy) > 2) state.previewDragged = true;
  state.previewPanX += dx;
  state.previewPanY += dy;
  state.previewLastX = event.clientX;
  state.previewLastY = event.clientY;
  applyPreviewTransform();
}

function stopPreviewDrag() {
  state.previewDragging = false;
}

function applyPreviewTransform() {
  el.resultPreviewImage.style.transform = `translate(${state.previewPanX}px, ${state.previewPanY}px) scale(${state.previewScale})`;
}

function isCoarsePointer() {
  return window.matchMedia('(pointer: coarse)').matches;
}

function closeResultPreview() {
  el.resultPreview.classList.add('hidden');
  el.resultPreview.classList.remove('zoomed');
  el.resultPreview.setAttribute('aria-hidden', 'true');
  el.resultPreviewImage.classList.remove('zoomed');
  el.resultPreviewImage.style.removeProperty('--preview-scale');
  el.resultPreviewImage.style.removeProperty('transform');
  state.previewScale = 1;
  state.previewPanX = 0;
  state.previewPanY = 0;
  state.previewDragging = false;
  state.previewDragged = false;
  el.resultPreviewImage.removeAttribute('src');
  updateResultHistoryNav();
  document.documentElement.classList.remove('modal-open');
  document.body.classList.remove('modal-open');
}

function jobStatusText(job) {
  if (job.status === 'queued') {
    return queueStatusText(job.queuePosition, job.queuedCount);
  }
  if (job.status === 'running') return '生成中';
  if (job.status === 'done') return '生成完成';
  if (job.status === 'failed') return '生成失败';
  return job.status || '';
}

function queueStatusText(position, count) {
  const total = Number(count || 0);
  const current = Number(position || 0);
  if (current <= 1 && total <= 1) return '准备生成中';
  return current ? `排队中（第 ${current} / ${total} 个）` : `排队中（${total} 个）`;
}

function queueLoadingText(position, count) {
  const total = Number(count || 0);
  const current = Number(position || 0);
  if (total > 1 && current > 0) return `正在排队，当前第 ${current} / ${total} 个`;
  return '准备生成，正在等待可用账号';
}

function setGenerateBusy(isBusy) {
  state.generating = isBusy;
  if (!isBusy) stopPreviewFeed();
  el.directGenerateBtn.disabled = isBusy;
  el.userToken.disabled = isBusy;
  el.saveTokenBtn.disabled = isBusy;
  el.generationCountControl.querySelectorAll('button').forEach((button) => {
    button.disabled = isBusy;
  });
  if (isBusy) el.directGenerateBtn.textContent = '生成中...';
  else updateGenerateCostLabel();
}

function previewMarkup() {
  return '<div class="live-generation-preview" hidden><img alt="生成中的预览图"></div>';
}

function startPreviewFeed(token) {
  stopPreviewFeed();
  if (!globalThis.EventSource) return;
  const feed = new EventSource(`/api/jobs/events?token=${encodeURIComponent(token)}`);
  state.previewFeed = feed;
  feed.onmessage = (event) => {
    if (!state.generating || state.previewFeed !== feed) return;
    let frame;
    try { frame = JSON.parse(event.data); } catch { return; }
    if (!state.previewJobs.has(frame.jobId)) return;
    const index = state.previewJobs.get(frame.jobId);
    const target = index === null ? el.imageFrame : el.imageFrame.querySelector(`[data-batch-index="${index}"]`);
    const preview = target?.querySelector('.live-generation-preview');
    if (!preview || target.classList.contains('finishing-generation') || !/^data:image\/(?:jpeg|png|webp);base64,/.test(frame.preview || '')) return;
    const percent = clampGenerationPercent(frame.progress?.percent);
    if (percent < Number(preview.dataset.percent || 0)) return;
    preview.dataset.percent = String(percent);
    preview.querySelector('img').src = frame.preview;
    preview.hidden = false;
    target.classList.add('has-generation-preview');
    if (index === null) setGenerationStreamProgress(frame.progress, true);
    else updateBatchCard(index, '', percent);
  };
  // EventSource reconnects automatically; normal job polling remains the fallback.
}

function stopPreviewFeed() {
  state.previewFeed?.close();
  state.previewFeed = null;
  state.previewJobs.clear();
}

function clearLivePreview(target) {
  target?.classList.remove('has-generation-preview');
  const preview = target?.querySelector('.live-generation-preview');
  if (!preview) return;
  preview.hidden = true;
  preview.dataset.percent = '0';
  preview.querySelector('img').removeAttribute('src');
}

window.addEventListener('pagehide', stopPreviewFeed);

function updateGenerateCostLabel() {
  el.directGenerateBtn.textContent = `生成图片（${formatGenerationCost(totalGenerationCost())}）`;
}

function formatGenerationCost(cost) {
  return usesOfficialKey() ? `预计 ${cost} Anlas` : `${cost}点`;
}

function setGenerationCount(value) {
  const count = [1, 2, 4].includes(Number(value)) ? Number(value) : 1;
  state.generationCount = count;
  el.generationCountControl.querySelectorAll('[data-generation-count]').forEach((button) => {
    const selected = Number(button.dataset.generationCount) === count;
    button.classList.toggle('selected', selected);
    button.setAttribute('aria-pressed', String(selected));
  });
  updateGenerateCostLabel();
}

function totalGenerationCost() {
  return generationCost() * state.generationCount;
}

function generationCost(size = el.sizeInput.value) {
  const model = el.modelInput.value;
  return generationPrice({
    size,
    model,
    steps: normalizeSteps(el.stepsInput.value),
    image: state.baseImage,
    strength: Number(el.img2imgStrengthInput?.value),
    refs: state.references
  }, {
    official: usesOfficialKey(),
    freeStandard: state.officialAccount?.freeStandard?.[model === 'nai-diffusion-5-full' ? 'v5' : 'v45'] === true
  });
}

function usesOfficialKey() {
  return String(el.userToken?.value ?? state.token ?? '').trim().startsWith('pst-');
}

function updateKeyMode() {
  el.mergePanel.hidden = usesOfficialKey();
  if (usesOfficialKey()) setMergePanelOpen(false);
  if (el.referenceNote) el.referenceNote.textContent = `每张参考图每出一张图另加 5 ${usesOfficialKey() ? 'Anlas' : '点'}，最多 4 张`;
  populateSizeOptions();
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function api(path, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), Number(options.timeoutMs || 15000));
  try {
    const headers = {};
    if (options.body) headers['content-type'] = 'application/json';
    if (options.token) headers['x-user-token'] = options.token;
    const response = await fetch(path, {
      method: options.method || 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal
    });
    const text = await response.text();
    const payload = text ? safeJson(text) : {};
    if (!response.ok) {
      const error = new Error(payload.error || text || `HTTP ${response.status}`);
      error.status = response.status;
      throw error;
    }
    return payload;
  } catch (error) {
    throw normalizeFetchError(error);
  } finally {
    clearTimeout(timer);
  }
}

function normalizeFetchError(error) {
  if (error?.name === 'AbortError') return new Error('连接服务超时，请稍后重试');
  if (/Failed to fetch|NetworkError/i.test(String(error?.message || ''))) return new Error('连接不到服务，请检查部署状态');
  return error;
}

function safeJson(text) {
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

async function copyText(text, message) {
  await navigator.clipboard.writeText(text);
  showToast(message);
}

function showToast(message, isError = false) {
  clearTimeout(state.toastTimer);
  el.toast.textContent = message;
  el.toast.classList.toggle('error', isError);
  el.toast.classList.add('show');
  state.toastTimer = setTimeout(() => el.toast.classList.remove('show'), 2600);
}
