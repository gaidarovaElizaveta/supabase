#!/usr/bin/env node
/**
 * Рендерит Mermaid-диаграммы из docs/diagrams/<группа>/*.md и docs/use-cases/*.md в соседние svg/*.svg.
 * Источник один — блок ```mermaid в .md, поэтому md и svg не расходятся.
 * Берутся только файлы, имя которых начинается с цифры.
 *
 *   npm run docs:diagrams
 *
 * Нужен установленный Google Chrome (путь можно задать CHROME_PATH) и интернет:
 * Mermaid загружается с CDN в headless-браузер, npm-зависимостей не добавляет.
 */
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIAGRAMS_DIR = path.join(ROOT, 'docs', 'diagrams');
const USE_CASES_DIR = path.join(ROOT, 'docs', 'use-cases');
const MERMAID_URL = 'https://cdn.jsdelivr.net/npm/mermaid@12.4.1/dist/mermaid.esm.min.mjs';
const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

// Папки с диаграммами: подпапки docs/diagrams (c4, …) и docs/use-cases.
const groups = [
  ...readdirSync(DIAGRAMS_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory())
    .map((e) => path.join(DIAGRAMS_DIR, e.name))
    .sort(),
  USE_CASES_DIR,
];

// name — уникальный ключ: путь .md без расширения относительно корня проекта.
const diagrams = groups.flatMap((dir) =>
  readdirSync(dir)
    .filter((f) => /^\d.*\.md$/.test(f))
    .sort()
    .map((file) => ({
      dir,
      name: path.relative(ROOT, path.join(dir, file.replace(/\.md$/, ''))),
      source: /```mermaid\n([\s\S]*?)```/.exec(readFileSync(path.join(dir, file), 'utf8'))?.[1],
    }))
    .filter((d) => d.source),
);

if (diagrams.length === 0) {
  console.error('В docs/diagrams/*/ и docs/use-cases нет .md с блоком ```mermaid');
  process.exit(1);
}

// Страница рендерит все диаграммы и кладёт результат в DOM в base64 (без проблем с экранированием).
const payload = JSON.stringify(diagrams).replace(/</g, '\\u003c');
const html = `<!DOCTYPE html><html><head><meta charset="utf-8"></head><body>
<pre id="out">pending</pre>
<script type="module">
  import mermaid from ${JSON.stringify(MERMAID_URL)};
  mermaid.initialize({
    startOnLoad: false,
    theme: 'default',
    fontFamily: 'Arial, Helvetica, sans-serif',
    // Чистый SVG-текст вместо HTML в <foreignObject>: файл открывается любым просмотрщиком.
    htmlLabels: false,
    // Переносы строк — только там, где они стоят в исходнике.
    markdownAutoWrap: false,
    flowchart: { htmlLabels: false, wrappingWidth: 600, curve: 'basis', padding: 12, nodeSpacing: 60, rankSpacing: 80 },
    sequence: { mirrorActors: false, wrap: false },
  });
  const result = {};
  for (const d of ${payload}) {
    try {
      result[d.name] = { svg: (await mermaid.render('d-' + d.name.replace(/[^a-z0-9]/gi, '-'), d.source)).svg };
    } catch (e) {
      result[d.name] = { error: String(e.message ?? e) };
    }
  }
  const bytes = new TextEncoder().encode(JSON.stringify(result));
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  document.getElementById('out').textContent = 'DONE:' + btoa(bin);
</script></body></html>`;

const tmp = mkdtempSync(path.join(os.tmpdir(), 'render-diagrams-'));
const page = path.join(tmp, 'render.html');
writeFileSync(page, html);

const chrome = spawnSync(
  CHROME,
  ['--headless=new', '--disable-gpu', '--virtual-time-budget=20000', '--dump-dom', pathToFileURL(page).href],
  { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 },
);
rmSync(tmp, { recursive: true, force: true });

if (chrome.error) {
  console.error(`Не удалось запустить Chrome (${CHROME}): ${chrome.error.message}. Укажите путь в CHROME_PATH.`);
  process.exit(1);
}
const encoded = /DONE:([A-Za-z0-9+/=]+)/.exec(chrome.stdout)?.[1];
if (!encoded) {
  console.error('Chrome не отрендерил диаграммы (нет доступа к CDN Mermaid?).');
  process.exit(1);
}

const result = JSON.parse(Buffer.from(encoded, 'base64').toString('utf8'));

let failed = false;
for (const { dir, name } of diagrams) {
  const { svg, error } = result[name] ?? { error: 'нет результата' };
  if (error) {
    console.error(`✖ ${name}: ${error}`);
    failed = true;
    continue;
  }
  // Белый фон, чтобы схема читалась и в тёмной теме просмотрщика.
  // У корневого <svg> уже есть style — дописываем в него, второй атрибут сломал бы XML.
  const withBackground = /^<svg[^>]*\sstyle="/.test(svg)
    ? svg.replace(/^(<svg[^>]*\sstyle=")/, '$1background-color:#ffffff;')
    : svg.replace(/^<svg /, '<svg style="background-color:#ffffff" ');
  // Страховка для XML-валидности: void-теги HTML должны быть самозакрытыми.
  const xmlSafe = withBackground.replace(/<br\s*>/g, '<br/>');
  const standalone = `<?xml version="1.0" encoding="UTF-8"?>\n${xmlSafe}\n`;
  const outDir = path.join(dir, 'svg');
  mkdirSync(outDir, { recursive: true });
  writeFileSync(path.join(outDir, `${path.basename(name)}.svg`), standalone);
  console.log(`✔ ${path.relative(ROOT, outDir)}/${path.basename(name)}.svg`);
}
process.exit(failed ? 1 : 0);
