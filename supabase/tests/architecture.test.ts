/**
 * Правила из AGENTS.md, которые проверяет код:
 *   - слои supabase/src: presentation → application → adapters, все могут импортировать shared;
 *     временное исключение: application → presentation/telegram/presenters/*;
 *   - Edge Functions импортируют из src только composition root (bot.ts, config.ts), shared
 *     и типы presentation; общий код не знает про Deno и HTTP-фреймворки;
 *   - presenter'ы названы <команда>Presenter.ts; юзкейсы и адаптеры не пишут текстов.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');
const FUNCTIONS = path.join(ROOT, 'functions');
const LAYERS = ['presentation', 'application', 'adapters', 'shared'] as const;
type Layer = (typeof LAYERS)[number];

/** Какие слои кому можно импортировать (кроме самого себя). */
const ALLOWED: Record<Layer, Layer[]> = {
  presentation: ['application', 'shared'],
  application: ['adapters', 'shared'],
  adapters: ['shared'],
  shared: [],
};
const PRESENTERS = path.join(SRC, 'presentation', 'telegram', 'presenters') + path.sep;

function filesIn(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? filesIn(path.join(dir, e.name)) : e.name.endsWith('.ts') ? [path.join(dir, e.name)] : [],
  );
}

/** [путь импорта, только типы?] для каждого import / export … from. */
function importsOf(file: string): { target: string; typeOnly: boolean; spec: string }[] {
  const source = readFileSync(file, 'utf8');
  return [...source.matchAll(/^(?:import|export)\s+(type\s+)?[^'"]*?from\s+'([^']+)'/gm)].map(([, type, spec]) => ({
    spec,
    typeOnly: Boolean(type),
    target: spec.startsWith('.') ? path.resolve(path.dirname(file), spec) : spec,
  }));
}

const layerOf = (file: string) => LAYERS.find((l) => file.startsWith(path.join(SRC, l) + path.sep)) ?? null;
const rel = (file: string) => path.relative(ROOT, file);

test('импорты между слоями src идут только в разрешённых направлениях', () => {
  const violations: string[] = [];
  for (const layer of LAYERS) {
    for (const file of filesIn(path.join(SRC, layer))) {
      for (const { target } of importsOf(file)) {
        const targetLayer = layerOf(target);
        if (targetLayer === layer) continue;
        if (targetLayer && ALLOWED[layer].includes(targetLayer)) continue;
        if (layer === 'application' && target.startsWith(PRESENTERS)) continue; // временное исключение
        violations.push(`${rel(file)} → ${rel(target)}`);
      }
    }
  }
  assert.deepEqual(violations, []);
});

test('Edge Functions: из src — только bot.ts, config.ts, shared и типы presentation', () => {
  const allowed = [path.join(SRC, 'bot.ts'), path.join(SRC, 'config.ts')];
  const violations: string[] = [];
  for (const file of filesIn(FUNCTIONS)) {
    for (const { target, typeOnly, spec } of importsOf(file)) {
      if (!spec.startsWith('.')) violations.push(`${rel(file)} → ${spec} (внешний модуль)`);
      if (!target.startsWith(SRC + path.sep)) continue;
      if (allowed.includes(target) || layerOf(target) === 'shared') continue;
      if (typeOnly && layerOf(target) === 'presentation') continue;
      violations.push(`${rel(file)} → ${rel(target)}`);
    }
  }
  assert.deepEqual(violations, []);
});

test('общий код (src) не зависит от рантайма и HTTP: без Deno, HTTP-фреймворков, node:* и внешних модулей', () => {
  for (const file of filesIn(SRC)) {
    const code = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\bDeno\./, rel(file));
    // Входящий HTTP — забота Edge Functions; исходящие вызовы (fetch) есть только у адаптеров.
    if (layerOf(file) !== 'adapters') assert.doesNotMatch(code, /\b(Request|Response|fetch)\b/, rel(file));
    for (const { spec } of importsOf(file)) assert.ok(spec.startsWith('.'), `${rel(file)} → ${spec}`);
  }
});

test('presenter\'ы названы <команда>Presenter.ts и экспортируют одноимённый объект', () => {
  for (const file of filesIn(PRESENTERS)) {
    const name = path.basename(file, '.ts');
    if (name === 'numbers') continue; // общий помощник форматирования чисел
    assert.match(name, /^[a-z]+Presenter$/, file);
    assert.match(readFileSync(file, 'utf8'), new RegExp(`export const ${name} = \\{`), file);
  }
});

test('юзкейсы и адаптеры не содержат текстов для пользователя', () => {
  // Пользовательские тексты — кириллица в строковых литералах; комментарии не считаются.
  for (const layer of ['application', 'adapters']) {
    for (const file of filesIn(path.join(SRC, layer))) {
      const code = readFileSync(file, 'utf8')
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      const literals = [...code.matchAll(/(['`])((?:(?!\1).)*[а-яё](?:(?!\1).)*)\1/gi)].map((m) => m[2]);
      // В деталях для лога (details:) кириллица допустима — пользователь их не видит.
      const userFacing = literals.filter((s) => !code.includes(`details: \`${s}\``) && !code.includes(`details: '${s}'`));
      assert.deepEqual(userFacing, [], rel(file));
    }
  }
});
