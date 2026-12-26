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

// Said in full where a colour sits on a chip that is dark in the light theme: the count on the open menu item.
const ON_A_DARK_CHIP = { 'src/components/Sidebar.tsx': ['text-amber-200'] };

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
    for (const match of source.matchAll(
      new RegExp(`(?<![\\w:-])((?:[\\w-]+:)*)text-(?:${HUES})-\\d+`, 'g'),
    )) {
      if (match[1].split(':').includes('dark')) continue;
      if (ON_A_DARK_CHIP[file]?.includes(match[0])) continue;
      report(match.index, `${match[0]}: use text-good, -warn, -bad, -info or -special`);
    }
  }

  for (const tag of source.matchAll(/<(?:motion\.)?(button|select|input)\b/g)) {
    for (const match of openingTag(source, tag.index).matchAll(
      /(?<![\w-])min-([hw])-(?:\[([\d.]+)px\]|([\d.]+))(?![\w%/])/g,
    )) {
      const size = match[2] ? Number(match[2]) : Number(match[3]) * SPACING_UNIT;
      // A field may shrink sideways to share its row with a label; its height is what a finger needs.
      const isFieldSharingItsRow = tag[1] === 'input' && match[1] === 'w' && size === 0;
      if (size < SMALLEST_TARGET && !isFieldSharingItsRow) {
        report(tag.index, `${match[0]} on something that is pressed, the smallest is 44px`);
      }
    }
  }
}

/** Everything from `<button` to the `>` that ends it, however its classes are put together. */
function openingTag(source, start) {
  let depth = 0;
  for (let i = start; i < source.length; i += 1) {
    if (source[i] === '{') depth += 1;
    else if (source[i] === '}') depth -= 1;
    else if (source[i] === '>' && depth === 0) return source.slice(start, i);
  }
  return source.slice(start);
}

if (problems.length > 0) {
  console.error(problems.join('\n'));
  console.error(`\n${problems.length} place(s) break the size and colour rules.`);
  process.exit(1);
}
console.log(`Sizes and colours are right in ${files.length} files.`);
