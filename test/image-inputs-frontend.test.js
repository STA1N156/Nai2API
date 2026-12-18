import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { baseImagePlan, referencePlan } from '../public/reference-sizes.js';

const app = readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8');
const section = (start, end) => app.slice(app.indexOf(start), app.indexOf(end, app.indexOf(start)));
const plain = value => JSON.parse(JSON.stringify(value));

test('reference and base image plans follow the official resize rules', () => {
  const v5 = (w, h) => plain(referencePlan(w, h, true));
  assert.deepEqual(v5(832, 1216), { width: 832, height: 1216, dx: 0, dy: 0, dw: 832, dh: 1216, background: null });
  assert.deepEqual(v5(1000, 1000), { width: 1024, height: 1024, dx: 0, dy: 0, dw: 1024, dh: 1024, background: null });
  assert.deepEqual(v5(2000, 1000), { width: 1408, height: 704, dx: 0, dy: 0, dw: 1408, dh: 704, background: null });
  assert.deepEqual(v5(2100, 1000), { width: 1472, height: 704, dx: -3, dy: 0, dw: 1478, dh: 704, background: null });

  const v45 = (w, h) => plain(referencePlan(w, h, false));
  assert.deepEqual(v45(800, 1200), { width: 1024, height: 1536, dx: 0, dy: 0, dw: 1024, dh: 1536, background: 'black' });
  assert.deepEqual(v45(1600, 900), { width: 1536, height: 1024, dx: 0, dy: 80, dw: 1536, dh: 864, background: 'black' });
  assert.deepEqual(v45(500, 500), { width: 1472, height: 1472, dx: 0, dy: 0, dw: 1472, dh: 1472, background: 'black' });

  assert.deepEqual(plain(baseImagePlan(1600, 900, 832, 1216)), { width: 832, height: 1216, dx: -665, dy: 0, dw: 2162, dh: 1216, background: null });
});

test('job bodies keep the original keys without images and pass image fields through unchanged', () => {
  const { jobRequestBody } = vm.runInNewContext(`
    ${section('const imageParamKeys =', 'const snippetParamOrder =')}
    ${section('function jobRequestBody(', 'async function pollJob(')}
    ({ jobRequestBody });
  `);
  const params = { token: 't', tag: 'x', model: 'nai-diffusion-5-full', artist: 'a', size: '竖图', steps: '28', scale: '6', cfg: '0',
    sampler: 'k_euler', negative: 'n', nocache: '1', noise_schedule: 'karras', cost: 6 };
  assert.deepEqual(Object.keys(jobRequestBody(params)), ['token', 'tag', 'model', 'artist', 'size', 'cost', 'steps', 'scale', 'cfg',
    'sampler', 'negative', 'nocache', 'noise_schedule']);
  const image = { image: 'a'.repeat(32), strength: 0.7, noise: 0, ref: ['b'.repeat(32), 'c'.repeat(32)], ref_type: ['character_style', 'costume'],
    ref_strength: [1, 4.5], ref_outfit: [1, 0] };
  const body = plain(jobRequestBody({ ...params, ...image }));
  for (const [key, value] of Object.entries(image)) assert.deepEqual(body[key], value);
  assert.equal('ref_fidelity' in body, false);
});

test('embed links are unchanged without images and carry comma-joined image fields', () => {
  const params = { token: 'STA1N-x', tag: 'girl', model: 'nai-diffusion-4-5-full', artist: '', size: '竖图', steps: 28, scale: '6', cfg: '0',
    sampler: 'k_euler', negative: '', nocache: '1', noise_schedule: 'karras', cost: 1 };
  const { buildSnippet } = vm.runInNewContext(`
    ${section('const imageParamKeys =', 'const referenceTypes =')}
    ${section('function readableQueryValue(', 'function updateUrlOutputs(')}
    ({ buildSnippet });
  `, { collectParams: () => params, location: { origin: 'https://x' }, maxUrlSteps: 28, normalizeSteps: Number });
  const url = snippet => snippet.match(/src="([^"]+)"/)[1];
  assert.equal(url(buildSnippet()), 'https://x/generate?tag=$1&token=STA1N-x&model=nai-diffusion-4-5-full&size=竖图&steps=28&scale=6&cfg=0&sampler=k_euler&nocache=0&noise_schedule=karras');
  assert.equal(url(buildSnippet({ ref: ['a', 'b'], ref_type: ['style', 'character'], ref_strength: [1, 0.5], ref_fidelity: [1, 0.2] })),
    `${url(buildSnippet())}&ref=a,b&ref_type=style,character&ref_strength=1,0.5&ref_fidelity=1,0.2`);
});

test('the reference section sits after style controls without extra help buttons', () => {
  const style = html.indexOf('<strong>风格控制</strong>');
  const references = html.indexOf('<strong>参考图</strong>');
  assert.ok(style > 0 && references > style);
  for (const id of ['baseImageFile', 'baseImagePreview', 'baseImageRemoveBtn', 'img2imgStrengthInput', 'img2imgNoiseInput', 'referenceFile', 'referenceList']) {
    assert.ok(html.indexOf(`id="${id}"`) > references, id);
    assert.ok(app.includes(`'${id}'`), id);
  }
  assert.match(html, /<input id="img2imgStrengthInput" type="range" min="0.01" max="0.99" step="0.01" value="0.7" \/>/);
  assert.match(html, /<input id="img2imgNoiseInput" type="range" min="0" max="0.99" step="0.01" value="0" \/>/);
  assert.equal((html.match(/data-parameter-help=/g) || []).length, 4);
});
