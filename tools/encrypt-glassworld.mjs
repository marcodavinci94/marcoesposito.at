#!/usr/bin/env node
/**
 * Verschlüsselt den Inhalt von /glassworld/ für die Passwortseite.
 *
 *   GW_PASSWORD='…' node tools/encrypt-glassworld.mjs encrypt <ordner>
 *   GW_PASSWORD='…' node tools/encrypt-glassworld.mjs decrypt <ordner>
 *
 * <ordner> enthält story.html, story.css und story.js im Klartext und muss
 * AUSSERHALB dieses Repos liegen: Das Repo ist öffentlich, hinein kommt nur
 * der verschlüsselte Inhalt (AES-256-GCM, Schlüssel per PBKDF2-SHA256 mit
 * 1.000.000 Runden, bei jedem Lauf neues Salz und neuer IV). Das Passwort
 * steht nirgends im Repo. "decrypt" holt den Klartext zum Weiterarbeiten
 * zurück in einen Ordner außerhalb des Repos.
 *
 * Beim Verschlüsseln setzt das Skript auch die CSP-Hashes in
 * glassworld/index.html neu (Inline-Skript und -Style der Seite und des
 * Inhalts). story.html darf deshalb keine style="…"- oder on…="…"-Attribute
 * enthalten.
 */
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { resolve, relative, isAbsolute, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webcrypto, createHash } from 'node:crypto';

const { subtle } = webcrypto;
const ITERATIONS = 1_000_000;
const FILES = { html: 'story.html', css: 'story.css', js: 'story.js' };
const PAYLOAD_RE = /(<script type="application\/json" id="payload">)([\s\S]*?)(<\/script>)/;

const repo = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const page = join(repo, 'glassworld', 'index.html');
const [mode, dirArg] = process.argv.slice(2);
const password = process.env.GW_PASSWORD;

function fail(msg) { console.error(msg); process.exit(1); }

if (!['encrypt', 'decrypt'].includes(mode) || !dirArg) {
  fail("Aufruf: GW_PASSWORD='…' node tools/encrypt-glassworld.mjs encrypt|decrypt <ordner>");
}
if (!password) fail('GW_PASSWORD fehlt.');
const dir = resolve(dirArg);
const rel = relative(repo, dir);
if (rel === '' || (!rel.startsWith('..') && !isAbsolute(rel))) fail(`Der Klartext-Ordner darf nicht im Repo liegen: ${dir}`);

const b64 = (u) => Buffer.from(u).toString('base64');
const unb64 = (s) => new Uint8Array(Buffer.from(s, 'base64'));
const sha = (s) => `'sha256-${createHash('sha256').update(s, 'utf8').digest('base64')}'`;

async function deriveKey(salt, iterations, usage) {
  const base = await subtle.importKey('raw', new TextEncoder().encode(password.normalize('NFC')), 'PBKDF2', false, ['deriveKey']);
  return subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations }, base, { name: 'AES-GCM', length: 256 }, false, [usage]);
}

let html = readFileSync(page, 'utf8');
if (!PAYLOAD_RE.test(html)) fail('Payload-Block in glassworld/index.html nicht gefunden.');

if (mode === 'encrypt') {
  const story = {};
  for (const [k, f] of Object.entries(FILES)) story[k] = readFileSync(join(dir, f), 'utf8');
  if (/<[^>]*\s(style|on[a-z]+)\s*=/i.test(story.html)) fail('story.html enthält style=- oder on…=-Attribute; die CSP blockiert sie.');

  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(salt, ITERATIONS, 'encrypt');
  const ct = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(story))));
  const payload = JSON.stringify({ v: 1, kdf: 'PBKDF2-SHA256', iter: ITERATIONS, salt: b64(salt), iv: b64(iv), ct: b64(ct) });

  html = html.replace(PAYLOAD_RE, (_, open, _old, close) => open + payload + close);
  const gateJs = html.match(/<script>([\s\S]*?)<\/script>/)[1];
  const gateCss = html.match(/<style>([\s\S]*?)<\/style>/)[1];
  html = html
    .replace(/script-src [^;"]*/, () => `script-src ${sha(gateJs)} ${sha(story.js)}`)
    .replace(/style-src [^;"]*/, () => `style-src ${sha(gateCss)} ${sha(story.css)}`);
  writeFileSync(page, html);
  console.log(`Verschlüsselt → glassworld/index.html (${Math.round(payload.length / 1024)} KB Payload)`);
} else {
  const data = JSON.parse(html.match(PAYLOAD_RE)[2]);
  let story;
  try {
    const key = await deriveKey(unb64(data.salt), data.iter, 'decrypt');
    const pt = await subtle.decrypt({ name: 'AES-GCM', iv: unb64(data.iv) }, key, unb64(data.ct));
    story = JSON.parse(new TextDecoder().decode(pt));
  } catch {
    fail('Entschlüsseln fehlgeschlagen. Falsches Passwort?');
  }
  mkdirSync(dir, { recursive: true });
  for (const [k, f] of Object.entries(FILES)) writeFileSync(join(dir, f), story[k]);
  console.log(`Entschlüsselt nach ${dir}`);
}
