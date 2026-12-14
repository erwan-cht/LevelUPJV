import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_FILES, readAttachments } from '../src/attachments.js';

const b64 = (s: string | Uint8Array) => Buffer.from(s).toString('base64');
// Plus petit PNG valide (1×1)
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

test('fichier de code : texte lu, nom gardé', async () => {
  const r = await readAttachments([{ name: 'requete.sql', mime: 'application/octet-stream', data: b64('SELECT * FROM t;') }]);
  assert.ok('texts' in r);
  assert.deepEqual(r.texts, [{ name: 'requete.sql', text: 'SELECT * FROM t;' }]);
  assert.deepEqual(r.images, []);
});

test('image : transmise telle quelle', async () => {
  const r = await readAttachments([{ name: 'capture.png', mime: 'image/png', data: PNG }]);
  assert.ok('images' in r);
  assert.deepEqual(r.images, [{ mime: 'image/png', data: PNG }]);
});

test('texte trop long : coupé, avec une mention', async () => {
  const r = await readAttachments([{ name: 'long.txt', mime: 'text/plain', data: b64('a'.repeat(50_000)) }]);
  assert.ok('texts' in r);
  assert.ok(r.texts[0].text.length < 21_000);
  assert.match(r.texts[0].text, /coupé/);
});

test('refus clairs', async () => {
  const err = async (files: unknown) => {
    const r = await readAttachments(files);
    return 'error' in r ? r.error : null;
  };
  assert.match((await err([{ name: 'virus.exe', mime: 'application/x-msdownload', data: b64('MZ') }]))!, /virus\.exe.*pris en charge/);
  assert.match((await err([{ name: 'faux.pdf', mime: 'application/pdf', data: b64('pas un pdf') }]))!, /faux\.pdf/);
  assert.match((await err([{ name: 'faux.png', mime: 'image/png', data: b64('pas une image') }]))!, /faux\.png/);
  assert.match((await err([{ name: 'bin.txt', mime: 'text/plain', data: b64(new Uint8Array([0, 1, 2, 0, 255])) }]))!, /bin\.txt/);
  const many = Array.from({ length: MAX_FILES + 1 }, (_, i) => ({ name: `f${i}.txt`, mime: 'text/plain', data: b64('x') }));
  assert.match((await err(many))!, new RegExp(`${MAX_FILES} fichiers`));
  assert.match((await err([{ name: 'gros.png', mime: 'image/png', data: 'A'.repeat(8 * 1024 * 1024) }]))!, /gros\.png.*Mo/);
});

test('rien ou n’importe quoi : aucun fichier', async () => {
  assert.deepEqual(await readAttachments(undefined), { texts: [], images: [] });
  assert.deepEqual(await readAttachments('x'), { texts: [], images: [] });
  assert.deepEqual(await readAttachments([{ name: 3 }]), { error: 'Un fichier joint est illisible.' });
});
