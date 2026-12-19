import assert from 'node:assert/strict';
import test from 'node:test';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateNovelAiImage, normalizeNovelAiRequest } from '../server/providers.js';
import { generationPrice } from '../public/generation-pricing.js';
import { baseImagePlan, referencePlan } from '../public/reference-sizes.js';

const v45 = 'nai-diffusion-4-5-full';
const v5 = 'nai-diffusion-5-full';
const [a, b, c] = ['a', 'b', 'c'].map(char => char.repeat(32));
const normalize = (input, model = v45) => normalizeNovelAiRequest({ tag: 'x', seed: 10, model, ...input }, {});

test('requests without image fields are unchanged; image fields parse, clamp and validate', () => {
  const plain = normalize({});
  assert.deepEqual(Object.keys(plain), ['tag', 'prompt', 'artist', 'model', 'negative', 'width', 'height', 'size',
    'requestedSteps', 'steps', 'scale', 'cfg', 'sampler', 'noiseSchedule', 'seed', 'cost']);
  assert.deepEqual(normalize({ image: '', ref: '' }), plain);
  assert.deepEqual(Object.entries(normalize({ image: a, strength: '5' })).slice(-3), [['image', a], ['strength', 0.99], ['noise', 0]]);
  assert.deepEqual(normalize({ ref: `${a}, ${b}`, ref_type: ',style', ref_strength: [0.5, 3], ref_fidelity: '0.2' }).refs, [
    { image: a, type: 'character', strength: 0.5, fidelity: 0.2 },
    { image: b, type: 'style', strength: 1, fidelity: 1 }
  ]);
  assert.deepEqual(normalize({ ref: [a, b, c], ref_type: 'costume,character_style', ref_strength: '-9', ref_outfit: '1,,1' }, v5).refs, [
    { image: a, type: 'costume', strength: -5, outfit: false },
    { image: b, type: 'character_style', strength: 1, outfit: true },
    { image: c, type: 'character', strength: 1, outfit: true }
  ]);
  for (const input of [{ image: '../secret' }, { ref: [a, 'nope'] }, { ref: [a, a, a, a, a] }, { ref: a, ref_type: 'costume' }]) {
    assert.throws(() => normalize(input), { statusCode: 400 });
  }
  assert.throws(() => normalize({ ref: a }, 'nai-diffusion-4-full'), { statusCode: 400 });
});

test('NovelAI request bodies carry img2img and director reference parameters', async t => {
  const bodies = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    bodies.push(JSON.parse(options.body));
    return Response.json({ image: Buffer.from('png').toString('base64') });
  });
  const send = async request => {
    await generateNovelAiImage({ ...request, inputData: { [a]: 'AAA', [b]: 'BBB', [c]: 'CCC' } }, { token: 'test' }, {}, { forceStream: false });
    return bodies.at(-1);
  };
  const plain = await send(normalize({}));
  assert.equal(plain.action, 'generate');
  assert.deepEqual(['image', 'strength', 'noise', 'extra_noise_seed', 'director_reference_images_cached'].filter(key => key in plain.parameters), []);

  const img2img = await send(normalize({ image: a, strength: 0.4, noise: 0.1 }));
  assert.equal(img2img.action, 'img2img');
  assert.deepEqual([img2img.parameters.image, img2img.parameters.strength, img2img.parameters.noise, img2img.parameters.extra_noise_seed], ['AAA', 0.4, 0.1, 9]);
  const legacy = await send(normalize({ image: a }, 'nai-diffusion-3'));
  assert.deepEqual([legacy.action, legacy.parameters.image, legacy.parameters.strength], ['img2img', 'AAA', 0.7]);

  const v45Body = (await send(normalize({ ref: [a, b], ref_type: 'character,character_style', ref_fidelity: '0.25' }))).parameters;
  assert.deepEqual(v45Body.director_reference_images_cached, [{ cache_secret_key: a, data: 'AAA' }, { cache_secret_key: b, data: 'BBB' }]);
  assert.deepEqual(v45Body.director_reference_descriptions[1], { caption: { base_caption: 'character&style', char_captions: [] }, legacy_uc: false });
  assert.deepEqual(v45Body.director_reference_information_extracted, [1, 1]);
  assert.deepEqual(v45Body.director_reference_strength_values, [1, 1]);
  assert.deepEqual(v45Body.director_reference_secondary_strength_values, [0.75, 0]);

  const captions = async outfit => (await send(normalize({ ref: [a, b, c, a], ref_type: 'character,style,character_style,costume', ref_outfit: outfit }, v5)))
    .parameters.director_reference_descriptions.map(item => item.caption.base_caption);
  assert.deepEqual(await captions(), ['character', 'style', 'character&style', 'costume']);
  assert.deepEqual(await captions('0,0,0,0'), ['character', 'style', 'character&style_anyoutfit', 'costume']);
  assert.deepEqual(await captions('1,1,1,1'), ['character_mainoutfit', 'style', 'character&style', 'costume']);
  assert.deepEqual(bodies.at(-1).parameters.director_reference_secondary_strength_values, [0, 0, 0, 0]);
});

test('pricing adds strength and per-reference charges without changing plain prices', () => {
  const price = (input, options) => generationPrice({ size: '竖图', model: v45, steps: 28, ...input }, options);
  assert.deepEqual([price({}), price({ model: v5 }), price({ steps: 35 }), price({}, { official: true })], [1, 6, 24, 20]);
  assert.deepEqual([price({ image: a, strength: 0.5 }), price({ steps: 35, image: a, strength: 0.5 }), price({ steps: 35, image: a, strength: 0.01 })], [1, 12, 2]);
  assert.deepEqual([price({ refs: [{}, {}] }), price({ steps: 35, refs: [{}, {}] }), price({ refs: [{}] }, { official: true, freeStandard: true })], [11, 34, 5]);
});

test('reference and base images follow the official resize rules', () => {
  // JSON drops the sign of -0 offsets.
  const plan = (resize, ...args) => JSON.parse(JSON.stringify(resize(...args)));
  assert.deepEqual(plan(referencePlan, 832, 1216, true), { width: 832, height: 1216, dx: 0, dy: 0, dw: 832, dh: 1216 });
  assert.deepEqual(plan(referencePlan, 2100, 1000, true), { width: 1472, height: 704, dx: -3, dy: 0, dw: 1478, dh: 704 });
  assert.deepEqual(plan(referencePlan, 100, 4000, true), { width: 256, height: 4096, dx: 0, dy: -3072, dw: 256, dh: 10240 });
  assert.deepEqual(plan(referencePlan, 1600, 900, false), { width: 1536, height: 1024, dx: 0, dy: 80, dw: 1536, dh: 864, background: 'black' });
  assert.deepEqual(plan(referencePlan, 500, 500, false), { width: 1472, height: 1472, dx: 0, dy: 0, dw: 1472, dh: 1472, background: 'black' });
  assert.deepEqual(plan(baseImagePlan, 1600, 900, 832, 1216), { width: 832, height: 1216, dx: -665, dy: 0, dw: 2162, dh: 1216 });
});

const key = 'pst-image-inputs-test-key';
const accountToken = 'image-inputs-account-token';
const listen = async server => { server.listen(0, '127.0.0.1'); await once(server, 'listening'); return server.address().port; };
// The server only checks the PNG signature, so any trailing bytes are fine.
const pngOf = text => Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), Buffer.from(text)]).toString('base64');

test('uploaded images are stored by hash and sent upstream by every entry', { timeout: 30_000 }, async t => {
  const dataDir = await mkdtemp(path.join(tmpdir(), 'nai2api-image-inputs-'));
  const calls = [];
  const upstream = http.createServer(async (req, res) => {
    const token = String(req.headers.authorization || '').replace('Bearer ', '');
    if (![key, accountToken].includes(token)) { res.writeHead(401); res.end('invalid token'); return; }
    res.setHeader('content-type', 'application/json');
    if (req.url === '/user/data') { res.end(JSON.stringify({ subscription: { tier: 3 } })); return; }
    let raw = '';
    for await (const chunk of req) raw += chunk;
    calls.push({ token, ...JSON.parse(raw) });
    res.end(JSON.stringify({ image: pngOf('result') }));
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
  const status = async (url, body) => (await post(url, body)).status;
  const admin = { 'x-admin-token': 'test-admin' };
  const siteKey = (await json(await post('/api/admin/users', { count: 1, credits: 25 }, admin))).users[0].token;

  const { id } = await json(await post('/api/inputs', { token: siteKey, image: `data:image/png;base64,${pngOf('base')}` }));
  assert.match(id, /^[a-f0-9]{32}$/);
  assert.deepEqual(await json(await post('/api/inputs', { image: pngOf('base') }, { 'x-user-token': siteKey })), { id });
  const { id: refId } = await json(await post('/api/inputs', { token: key, image: pngOf('reference') }));
  assert.equal(await status('/api/inputs', { image: pngOf('base') }), 401);
  assert.equal(await status('/api/inputs', { token: 'pst-not-a-real-key', image: pngOf('other') }), 401);
  assert.equal(await status('/api/inputs', { token: siteKey, image: 'A'.repeat(11.5 * 1024 * 1024) }), 413);
  assert.equal(await status('/api/inputs', { token: siteKey, image: Buffer.from('GIF89a').toString('base64') }), 400);
  assert.equal(await status('/api/web/jobs', { token: key, tag: 'x', image: 'f'.repeat(32) }), 400);
  assert.equal(await status('/api/web/jobs', { token: key, tag: 'x', ref: 'f'.repeat(32), refs: [] }), 400);

  const waitDone = async (job, token) => {
    for (let n = 0; !['done', 'failed'].includes(job.status) && n < 100; n++) {
      await new Promise(resolve => setTimeout(resolve, 50));
      job = await json(await fetch(`${origin}/api/jobs/${job.id}`, { headers: { 'x-user-token': token } }));
    }
    assert.equal(job.status, 'done', JSON.stringify(job));
    return job;
  };
  const sent = () => [calls.at(-1).token, calls.at(-1).action, calls.at(-1).parameters.image, calls.at(-1).parameters.strength];

  // Official key path: img2img plus one character reference.
  await waitDone(await json(await post('/api/web/jobs', { token: key, tag: 'x', image: id, ref: [refId], nocache: '1' })), key);
  assert.deepEqual(sent(), [key, 'img2img', pngOf('base'), 0.7]);
  assert.equal(calls.at(-1).parameters.director_reference_images_cached[0].data, pngOf('reference'));

  // Site key path through the account pool.
  await json(await post('/api/admin/accounts', { token: accountToken }, admin));
  const job = await waitDone(await json(await post('/api/web/jobs', { token: siteKey, tag: 'x', image: id, strength: 0.5, nocache: '1' })), siteKey);
  assert.deepEqual([job.cost, ...sent()], [1, accountToken, 'img2img', pngOf('base'), 0.5]);

  // OpenAI entry: the same fields go in the `nai` object.
  await json(await post('/v1/chat/completions', {
    model: 'nai-diffusion-4-5-full:k_euler_ancestral', nai: { image: id, strength: 0.4 },
    messages: [{ role: 'user', content: '提示词:x\n画师串:\n尺寸:竖图\n提示词引导值:6\n缩放引导值:0\n负面提示词:' }]
  }, { authorization: `Bearer ${siteKey}` }));
  assert.deepEqual(sent(), [accountToken, 'img2img', pngOf('base'), 0.4]);
  assert.doesNotMatch(output, /Error/);
});
