import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { access, mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateNovelAiImage, inputImageIds, normalizeNovelAiRequest } from '../server/providers.js';
import { generationPrice } from '../public/generation-pricing.js';

const v45 = 'nai-diffusion-4-5-full', v5 = 'nai-diffusion-5-full';
const a = 'a'.repeat(32), b = 'b'.repeat(32), c = 'c'.repeat(32);
const normalize = (input, model = v45) => normalizeNovelAiRequest({ tag: 'x', seed: 10, model, ...input }, {});
const rejects400 = (fn, message) => assert.throws(fn, error => error.statusCode === 400 && (!message || error.message === message));

test('requests without image fields keep the original keys and order', () => {
  const request = normalize({});
  assert.deepEqual(Object.keys(request), ['tag', 'prompt', 'artist', 'model', 'negative', 'width', 'height', 'size',
    'requestedSteps', 'steps', 'scale', 'cfg', 'sampler', 'noiseSchedule', 'seed', 'cost']);
  assert.deepEqual(inputImageIds(request), []);
  assert.deepEqual(normalize({ image: '', ref: '' }), request);
});

test('img2img and reference fields parse, clamp and validate', () => {
  assert.deepEqual(Object.entries(normalize({ image: a })).slice(-3), [['image', a], ['strength', 0.7], ['noise', 0]]);
  const clamped = normalize({ image: a, strength: '5', noise: '-1' });
  assert.deepEqual([clamped.strength, clamped.noise], [0.99, 0]);

  const list = normalize({ ref: [a, b, c], ref_type: ['style', 'character_style'], ref_strength: [0.5, 3], ref_fidelity: [0.2] });
  const text = normalize({ ref: ` ${a}, ${b},,${c} `, ref_type: 'style,character_style', ref_strength: '0.5,3', ref_fidelity: '0.2' });
  assert.deepEqual(list.refs, text.refs);
  assert.deepEqual(text.refs, [
    { image: a, type: 'style', strength: 0.5, fidelity: 0.2 },
    { image: b, type: 'character_style', strength: 1, fidelity: 1 },
    { image: c, type: 'character', strength: 1, fidelity: 1 }
  ]);
  assert.deepEqual(normalize({ ref: `${a},${b},${c}`, ref_type: 'costume,character_style', ref_strength: '-9,4', ref_outfit: 'true,0,1', ref_fidelity: '0.1' }, v5).refs, [
    { image: a, type: 'costume', strength: -5, outfit: false },
    { image: b, type: 'character_style', strength: 4, outfit: false },
    { image: c, type: 'character', strength: 1, outfit: true }
  ]);
  // Without ref_outfit only character_style keeps the outfit, as in the official UI.
  assert.deepEqual(normalize({ ref: [a, b, c, a], ref_type: 'character,style,character_style,costume' }, v5).refs.map(ref => ref.outfit), [false, false, true, false]);
  // Empty items keep their position, so a later value never slides onto an earlier image.
  assert.deepEqual(normalize({ ref: `${a},${b}`, ref_type: ',style', ref_strength: ',0.5' }).refs.map(ref => [ref.type, ref.strength]), [['character', 1], ['style', 0.5]]);
  assert.deepEqual(inputImageIds({ image: c, ref: `${a},${b}` }), [c, a, b]);
  assert.deepEqual(inputImageIds(normalize({ image: c, ref: [a, b] })), [c, a, b]);

  rejects400(() => normalize({ image: '../secret' }));
  rejects400(() => normalize({ ref: [a, 'nope'] }));
  rejects400(() => inputImageIds({ ref: '../../x' }));
  rejects400(() => normalize({ ref: [a, a, a, a, a] }));
  rejects400(() => normalize({ ref: a, ref_type: 'costume' }), 'V4.5 不支持服装参考。');
  rejects400(() => normalize({ ref: a }, 'nai-diffusion-4-full'), '该模型不支持角色参考。');
  assert.equal(normalize({ ref: [a, a, a, a] }).refs.length, 4);
});

test('NovelAI request bodies carry img2img and director reference parameters', async t => {
  const bodies = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    bodies.push(JSON.parse(options.body));
    return Response.json({ image: Buffer.from('png').toString('base64') });
  });
  const send = request => generateNovelAiImage(request, { token: 'test' }, {}, { forceStream: false }).then(() => bodies.at(-1));
  const inputData = { [a]: 'AAA', [b]: 'BBB', [c]: 'CCC' };

  const plain = await send(normalize({}));
  assert.equal(plain.action, 'generate');
  for (const key of ['image', 'strength', 'noise', 'extra_noise_seed', 'director_reference_images_cached']) assert.ok(!(key in plain.parameters));

  const img2img = await send({ ...normalize({ image: a, strength: 0.4, noise: 0.1 }), inputData });
  assert.equal(img2img.action, 'img2img');
  assert.deepEqual([img2img.parameters.image, img2img.parameters.strength, img2img.parameters.noise, img2img.parameters.extra_noise_seed], ['AAA', 0.4, 0.1, 9]);
  const legacy = await send({ ...normalize({ image: a }, 'nai-diffusion-3'), inputData });
  assert.deepEqual([legacy.action, legacy.parameters.image], ['img2img', 'AAA']);

  const types = 'character,style,character_style';
  const v45Body = (await send({ ...normalize({ ref: [a, b, c], ref_type: types, ref_fidelity: '0.25,1,0' }), inputData })).parameters;
  assert.deepEqual(v45Body.director_reference_images_cached, [
    { cache_secret_key: a, data: 'AAA' }, { cache_secret_key: b, data: 'BBB' }, { cache_secret_key: c, data: 'CCC' }
  ]);
  assert.deepEqual(v45Body.director_reference_descriptions[0], { caption: { base_caption: 'character', char_captions: [] }, legacy_uc: false });
  assert.deepEqual(v45Body.director_reference_descriptions.map(item => item.caption.base_caption), ['character', 'style', 'character&style']);
  assert.deepEqual(v45Body.director_reference_information_extracted, [1, 1, 1]);
  assert.deepEqual(v45Body.director_reference_strength_values, [1, 1, 1]);
  assert.deepEqual(v45Body.director_reference_secondary_strength_values, [0.75, 0, 1]);

  const captions = async outfit => {
    const ids = [a, b, c, a];
    const parameters = (await send({ ...normalize({ ref: ids, ref_type: `${types},costume`, ref_outfit: ids.map(() => outfit) }, v5), inputData })).parameters;
    assert.deepEqual(parameters.director_reference_secondary_strength_values, [0, 0, 0, 0]);
    for (const key of Object.keys(parameters).filter(name => name.startsWith('director_'))) assert.equal(parameters[key].length, 4);
    return parameters.director_reference_descriptions.map(item => item.caption.base_caption);
  };
  assert.deepEqual(await captions('0'), ['character', 'style', 'character&style_anyoutfit', 'costume']);
  assert.deepEqual(await captions('1'), ['character_mainoutfit', 'style', 'character&style', 'costume']);
  assert.deepEqual(await captions(undefined), ['character', 'style', 'character&style', 'costume']);
});

test('pricing adds strength and per-reference charges without changing plain prices', () => {
  const refs = [{}, {}];
  assert.equal(generationPrice({ size: '竖图', model: v45, steps: 28 }), 1);
  assert.equal(generationPrice({ size: '竖图', model: v5, steps: 28 }), 6);
  assert.equal(generationPrice({ size: '竖图', model: v45, steps: 35 }), 24);
  assert.equal(generationPrice({ size: '2K方图', model: v5, steps: 28 }), 53);
  assert.equal(generationPrice({ size: '竖图', model: v45, steps: 28 }, { official: true, freeStandard: true }), 0);
  assert.equal(generationPrice({ size: '竖图', model: v45, steps: 28 }, { official: true }), 20);

  assert.equal(generationPrice({ size: '竖图', model: v45, steps: 28, image: a, strength: 0.5 }), 1);
  assert.equal(generationPrice({ size: '竖图', model: v45, steps: 35, image: a, strength: 0.5 }), 12);
  assert.equal(generationPrice({ size: '2K方图', model: v5, steps: 28, image: a, strength: 0.5 }), 27);
  assert.equal(generationPrice({ size: '竖图', model: v45, steps: 35, image: a, strength: 0.01 }), 2);
  assert.equal(generationPrice({ size: '竖图', model: v45, steps: 28, refs }), 11);
  assert.equal(generationPrice({ size: '竖图', model: v5, steps: 28, refs }), 16);
  assert.equal(generationPrice({ size: '竖图', model: v45, steps: 35, refs }), 34);
  assert.equal(generationPrice({ size: '竖图', model: v45, steps: 35, image: a, strength: 0.5, refs }), 22);
  assert.equal(generationPrice({ size: '竖图', model: v45, steps: 28, refs }, { official: true, freeStandard: true }), 10);
  assert.equal(generationPrice({ size: '竖图', model: v45, steps: 28, refs }, { official: true }), 30);
});

const key = 'pst-image-inputs-test-key';
const accountToken = 'image-inputs-account-token';
const listen = async server => { server.listen(0, '127.0.0.1'); await once(server, 'listening'); return server.address().port; };
// The server only checks the PNG signature, so any trailing bytes are fine.
const pngOf = text => Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(text)]);

test('upload route stores PNGs by hash and generation sends the uploaded image upstream', { timeout: 30_000 }, async t => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'nai2api-image-inputs-'));
  const calls = [];
  const upstream = http.createServer(async (req, res) => {
    const token = String(req.headers.authorization || '').replace('Bearer ', '');
    if (![key, accountToken].includes(token)) { res.writeHead(401); res.end('invalid token'); return; }
    res.setHeader('content-type', 'application/json');
    if (req.url === '/user/data') { res.end(JSON.stringify({ subscription: { tier: 3 } })); return; }
    let raw = '';
    for await (const chunk of req) raw += chunk;
    calls.push({ token, body: JSON.parse(raw) });
    if (calls.at(-1).body.parameters.strength === 0.33) { res.writeHead(400); res.end('{"message":"rejected"}'); return; }
    res.end(JSON.stringify({ image: pngOf('result').toString('base64') }));
  });
  const upstreamPort = await listen(upstream);
  const portProbe = http.createServer();
  const port = await listen(portProbe);
  await new Promise(resolve => portProbe.close(resolve));
  const child = spawn(process.execPath, ['server/index.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: { ...process.env, HOST: '127.0.0.1', PORT: String(port), DATA_DIR: dataDir, ADMIN_TOKEN: 'test-admin',
      NOVELAI_API_URL: `http://127.0.0.1:${upstreamPort}`, NOVELAI_ACCOUNT_API_URL: `http://127.0.0.1:${upstreamPort}`, MOCK_WHEN_NO_ACCOUNT: 'false' },
    stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true
  });
  let output = '';
  child.stdout.on('data', data => { output += data; });
  child.stderr.on('data', data => { output += data; });
  t.after(async () => {
    if (child.exitCode === null) { const exited = once(child, 'exit'); child.kill(); await exited; }
    upstream.closeAllConnections();
    await new Promise(resolve => upstream.close(resolve));
    assert.equal(path.dirname(dataDir), tmpdir());
    assert.match(path.basename(dataDir), /^nai2api-image-inputs-/);
    await rm(dataDir, { recursive: true, force: true });
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Server startup failed: ${output}`)), 10_000);
    child.stdout.on('data', () => { if (output.includes('listening on')) { clearTimeout(timer); resolve(); } });
    child.once('exit', () => { clearTimeout(timer); reject(new Error(`Server exited: ${output}`)); });
  });

  const origin = `http://127.0.0.1:${port}`;
  const post = (url, body, headers = {}) => fetch(origin + url, {
    method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(5000)
  });
  const json = async response => {
    assert.equal(response.ok, true, `${response.status} ${await response.clone().text()}`);
    return response.json();
  };
  const admin = { 'x-admin-token': 'test-admin' };
  const siteKey = (await json(await post('/api/admin/users', { count: 1, credits: 25 }, admin))).users[0].token;

  const base = pngOf('base'), reference = pngOf('reference');
  const { id } = await json(await post('/api/inputs', { token: siteKey, image: `data:image/png;base64,${base.toString('base64')}` }));
  assert.match(id, /^[a-f0-9]{32}$/);
  assert.deepEqual(await json(await post('/api/inputs', { image: base.toString('base64') }, { 'x-user-token': siteKey })), { id });
  await access(path.join(dataDir, 'inputs', `${id}.png`));
  const { id: refId } = await json(await post('/api/inputs', { token: key, image: reference.toString('base64') }));
  assert.notEqual(refId, id);

  assert.equal((await post('/api/inputs', { image: base.toString('base64') })).status, 401);
  // A key NovelAI does not accept cannot store anything.
  assert.equal((await post('/api/inputs', { token: 'pst-not-a-real-key', image: pngOf('other').toString('base64') })).ok, false);
  assert.equal((await readdir(path.join(dataDir, 'inputs'))).length, 2);
  for (const size of [13, 11.5]) {
    const tooLarge = await post('/api/inputs', { token: siteKey, image: 'A'.repeat(size * 1024 * 1024) });
    assert.deepEqual([tooLarge.status, await tooLarge.json()], [413, { error: '图片太大，最大 8MB。' }]);
  }
  const notPng = await post('/api/inputs', { token: siteKey, image: Buffer.from('GIF89a').toString('base64') });
  assert.equal(notPng.status, 400);
  assert.deepEqual(await notPng.json(), { error: '只支持 PNG 图片。' });
  const missing = await post('/api/web/jobs', { token: key, tag: 'x', image: 'f'.repeat(32), nocache: '1' });
  assert.equal(missing.status, 400);
  assert.deepEqual(await missing.json(), { error: '参考图不存在或已过期，请重新上传。' });
  assert.equal((await post('/api/web/jobs', { token: key, tag: 'x', ref: 'f'.repeat(32), refs: [], nocache: '1' })).status, 400);

  const waitDone = async (job, token) => {
    for (let n = 0; !['done', 'failed'].includes(job.status) && n < 100; n++) {
      await new Promise(resolve => setTimeout(resolve, 50));
      job = await json(await fetch(`${origin}/api/jobs/${job.id}`, { headers: { 'x-user-token': token } }));
    }
    assert.equal(job.status, 'done', JSON.stringify(job));
    return job;
  };

  // Official key path: img2img plus one character reference.
  await waitDone(await json(await post('/api/web/jobs', { token: key, tag: 'x', image: id, ref: [refId], nocache: '1' })), key);
  const official = calls.at(-1).body;
  assert.equal(official.action, 'img2img');
  assert.equal(official.parameters.image, base.toString('base64'));
  assert.equal(official.parameters.strength, 0.7);
  assert.equal(official.parameters.director_reference_images_cached[0].data, reference.toString('base64'));

  // Site key path through the account pool.
  await json(await post('/api/admin/accounts', { token: accountToken }, admin));
  const before = calls.length;
  const job = await waitDone(await json(await post('/api/web/jobs', { token: siteKey, tag: 'x', image: id, strength: 0.5, nocache: '1' })), siteKey);
  assert.equal(job.cost, 1);
  const site = calls.slice(before).find(call => call.token === accountToken).body;
  assert.equal(site.action, 'img2img');
  assert.equal(site.parameters.image, base.toString('base64'));
  assert.equal(site.parameters.strength, 0.5);
  assert.doesNotMatch(output, /Error/);

  // OpenAI entry: the same fields go in the `nai` object.
  const chat = nai => post('/v1/chat/completions', {
    model: 'nai-diffusion-4-5-full:k_euler_ancestral', nai,
    messages: [{ role: 'user', content: '提示词:x\n画师串:\n尺寸:竖图\n提示词引导值:6\n缩放引导值:0\n负面提示词:' }]
  }, { authorization: `Bearer ${siteKey}` });
  await json(await chat({ image: id, strength: 0.4 }));
  assert.deepEqual([calls.at(-1).body.action, calls.at(-1).body.parameters.strength], ['img2img', 0.4]);
  assert.equal((await chat({ image: 'f'.repeat(32) })).status, 400);

  // A failed img2img job gives the credits back.
  const balance = async () => (await json(await fetch(`${origin}/api/me`, { headers: { 'x-user-token': siteKey } }))).balance;
  const balanceBefore = await balance();
  let failed = await json(await post('/api/web/jobs', { token: siteKey, tag: 'x', image: id, strength: 0.33, nocache: '1' }));
  for (let n = 0; failed.status !== 'failed' && n < 100; n++) {
    await new Promise(resolve => setTimeout(resolve, 50));
    failed = await json(await fetch(`${origin}/api/jobs/${failed.id}`, { headers: { 'x-user-token': siteKey } }));
  }
  assert.equal(failed.status, 'failed', JSON.stringify(failed));
  assert.equal(await balance(), balanceBefore);
});
