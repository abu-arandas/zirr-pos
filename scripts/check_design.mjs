// Keeps the sizes and colours a till is read and worked by, by looking at the source:
//
//   * no text under 12 pixels;
//   * coloured words use the five named colours (good, warn, bad, info, special), which are readable in both
//     themes, rather than a shade picked for one of them;
//   * nothing that is pressed asks for less than the 44 pixels every button gets from src/index.css.
//
// Run from the project root:   node scripts/check_design.mjs
//
// scripts/check_touch.mjs measures the same things on the running screens.
import { readFileSync, readdirSync } from 'node:fs';

const SMALLEST_TEXT = 12;
const SMALLEST_TARGET = 44;
const SPACING_UNIT = 4;

// Always dark, whatever the theme, so the named colours do not apply.
const ALWAYS_DARK = ['src/components/CustomerDisplay.tsx', 'src/components/NotificationCenter.tsx'];

const HUES =
  'red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const problems = [];

const files = readdirSync('src', { recursive: true })
  .map((name) => `src/${name.replaceAll('\\', '/')}`)
  .filter((name) => /\.(tsx|css)$/.test(name));

for (const file of files) {
  const source = readFileSync(file, 'utf8');
  const report = (index, message) =>
    problems.push(`${file}:${source.slice(0, index).split('\n').length}  ${message}`);

  for (const match of source.matchAll(/text-\[([\d.]+)(px|rem)\]|font-size:\s*([\d.]+)(px|rem)/g)) {
    const size = Number(match[1] ?? match[3]) * ((match[2] ?? match[4]) === 'rem' ? 16 : 1);
    if (size < SMALLEST_TEXT) report(match.index, `text of ${size}px, the smallest is 12px`);
  }

  if (!file.endsWith('.tsx')) continue;

  if (!ALWAYS_DARK.includes(file)) {
    // A shade for the dark theme alone is fine as long as the light one is not a raw hue too.
    for (const match of source.matchAll(new RegExp(`(?<![\\w:-])text-(${HUES})-\\d+`, 'g'))) {
      if (/bg-zinc-900|bg-amber-400\/20/.test(lineAt(source, match.index))) continue;
      report(match.index, `${match[0]}: use text-good, -warn, -bad, -info or -special`);
    }
  }

  for (const tag of source.matchAll(
    /<(?:motion\.)?(?:button|select|input)\b[\s\S]*?className=(?:"|\{`)([^"`]*)/g,
  )) {
    for (const match of tag[1].matchAll(
      /(?<![\w:-])min-[hw]-(?:\[([\d.]+)px\]|([\d.]+))(?![\w%/])/g,
    )) {
      const size = match[1] ? Number(match[1]) : Number(match[2]) * SPACING_UNIT;
      // Beside a field's own label an input may shrink sideways; its height is what a finger needs.
      if (size < SMALLEST_TARGET && !match[0].endsWith('min-w-0')) {
        report(tag.index, `${match[0]} on something that is pressed, the smallest is 44px`);
      }
    }
  }
}

function lineAt(source, index) {
  const end = source.indexOf('\n', index);
  return source.slice(source.lastIndexOf('\n', index) + 1, end < 0 ? undefined : end);
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} place(s) break the size and colour rules.`);
  process.exit(1);
}
console.log(`Sizes and colours are right in ${files.length} files.`);
