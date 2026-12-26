// Keeps every screen looking like the others, by looking at the source:
//
//   * colours are the named ones in src/index.css, never a Tailwind hue or a colour written out;
//   * corners are 8, 12 or 16 pixels (`rounded-control`, `-card`, `-window`), or round;
//   * what is pressed or typed in is 44, 56 or 64 pixels high (`h-touch`, `-main`, `-key`), never less than 44;
//   * a heading is a `page-title` or a `section-title`; text is Rubik, up to semibold, in the case it was
//     written in and without spread letters, which pull Arabic words apart;
//   * no text under 12 pixels;
//   * class names put together from parts keep the space between them;
//   * what moves takes its speed from src/lib/motion.ts, nothing is slower than 240 milliseconds or keeps
//     moving once it is done, and a chart is drawn at once.
//
// Run from the project root:   node scripts/check_design.mjs
//
// scripts/check_touch.mjs measures sizes and contrast on the running screens.
import { readFileSync, readdirSync } from 'node:fs';

const SMALLEST_TEXT = 12;
const SMALLEST_TARGET = 44;
const SPACING_UNIT = 4;
const LONGEST_MOVE = 240;

// A receipt on the screen looks like the one on paper: its typeface, its capitals.
const RECEIPT = ['src/components/register/ReceiptPreview.tsx'];
// Read from across the counter, so its words are larger than any title in the app.
const READ_FROM_AFAR = ['src/components/CustomerDisplay.tsx'];
// Not the app's own look: the brand mark, a barcode, chart series that must stay apart for the colour blind,
// and what is written into the printer's own window.
const OWN_COLOURS = [
  'src/components/Logo.tsx',
  'src/components/BarcodeSvg.tsx',
  'src/lib/chartPalette.ts',
  'src/components/ShiftScreen.tsx',
  'src/lib/printing/',
];

const PAINTS =
  'bg|text|border(?:-[trblsexy])?|ring|from|via|to|fill|stroke|divide|shadow|outline|accent|decoration|placeholder|caret';
const HUES =
  'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const problems = [];

const files = readdirSync('src', { recursive: true })
  .map((name) => `src/${name.replaceAll('\\', '/')}`)
  .filter((name) => /\.(tsx?|css)$/.test(name) && !name.includes('/locales/'));

for (const file of files) {
  const source = withoutComments(readFileSync(file, 'utf8'));
  const report = (index, message) =>
    problems.push(`${file}:${source.slice(0, index).split('\n').length}  ${message}`);
  /** Reports every match of a class name that stands on its own, whatever `hover:` or `dark:` is in front. */
  const refuse = (name, message) => {
    for (const match of source.matchAll(
      new RegExp(`(?<![\\w:/.-])(?:[\\w-]+:)*(${name})(?![\\w-])`, 'g'),
    )) {
      report(match.index, `${match[0]}: ${message}`);
    }
  };

  // What a printer puts on paper has its own sizes.
  const isPrinted = file.startsWith('src/lib/printing/');
  for (const match of source.matchAll(/text-\[([\d.]+)(px|rem)\]|font-size:\s*([\d.]+)(px|rem)/g)) {
    const size = Number(match[1] ?? match[3]) * ((match[2] ?? match[4]) === 'rem' ? 16 : 1);
    if (size < SMALLEST_TEXT && !isPrinted)
      report(match.index, `text of ${size}px, the smallest is 12px`);
  }

  if (file.endsWith('.css')) {
    // A colour is written out once, where it gets its name.
    for (const match of source.matchAll(/^(?!\s*--).*?(#[\da-f]{3,8}\b|\b(?:rgb|hsl)a?\()/gim)) {
      report(match.index, `${match[1]} outside a --name: use var(--…)`);
    }
    for (const corner of source.matchAll(/border-radius:\s*([^;]+);/g)) {
      const radius = corner[1];
      if (!/^(?:var\(--radius-(?:control|card|window)\)|9{3,4}px)(?: !important)?$/.test(radius)) {
        report(corner.index, `a corner of ${radius}: use var(--radius-control), -card or -window`);
      }
    }
    // The dot that says "syncing" goes on for as long as the work does.
    for (const move of source.matchAll(
      /(?<![\w-])(?:transition|animation|--transition-\w+):([^;]+);/g,
    )) {
      if (longest(move[1]) > LONGEST_MOVE && !move[1].includes('pulse-dot'))
        report(move.index, `${longest(move[1])} ms: nothing moves for longer than ${LONGEST_MOVE}`);
    }
    continue;
  }

  if (!OWN_COLOURS.some((path) => file.startsWith(path))) {
    for (const match of source.matchAll(
      /#[\da-f]{6}\b|#[\da-f]{3}\b(?=['"`])|\b(?:rgb|hsl)a?\(/gi,
    )) {
      report(match.index, `${match[0]}: use a colour from src/index.css`);
    }
  }

  if (!file.endsWith('.tsx')) continue;

  if (
    / transition=\{| delay:|stagger/.test(source) &&
    file !== 'src/components/shared/MotionRules.tsx'
  ) {
    report(
      source.search(/ transition=\{| delay:|stagger/),
      'its own speed: take it from src/lib/motion.ts',
    );
  }
  for (const match of source.matchAll(/(?<![\w-])(?:duration|delay)-(\d+)/g)) {
    if (match[0].startsWith('delay') || Number(match[1]) > LONGEST_MOVE)
      report(
        match.index,
        `${match[0]}: nothing moves for longer than ${LONGEST_MOVE} ms or starts late`,
      );
  }
  // On top of src/lib/motion.ts it makes every press last twice as long.
  refuse('transition-all', 'use transition-colors, movement comes from src/lib/motion.ts');
  // Turning and pulsing say that work is going on; anything else that never stops only distracts.
  for (const match of source.matchAll(/(?<![\w-])animate-(?!spin|pulse)[\w-]+/g)) {
    report(match.index, `${match[0]}: it never stops moving`);
  }
  for (const mark of source.matchAll(/<(?:Area|Bar|Line|Pie|Tooltip)\s/g)) {
    if (!openingTag(source, mark.index).includes('isAnimationActive={false}'))
      report(mark.index, `${mark[0].trim()}: a chart is drawn at once, isAnimationActive={false}`);
  }

  // `w-full${extra}` makes one long name that means nothing, and both classes are lost without a word.
  for (const match of source.matchAll(/className=\{`([^`]*)/g)) {
    const joined = /[\w\])}]\$\{|\}[\w[]/.exec(withoutCode(match[1]));
    if (joined) report(match.index, 'class names that run together: put a space beside ${');
  }

  refuse(
    `(?:${PAINTS})-(?:${HUES})-\\d+(?:/[\\d.]+)?`,
    'use primary, good, warn, bad or a neutral',
  );
  refuse(
    'rounded(?:-(?:[trblse]|[tbse][lrse]))?(?:-(?:xs|sm|md|lg|xl|[234]xl|\\[[^\\]]+\\]))?(?=[\\s"\'`])',
    'use rounded-control, -card, -window or -full',
  );
  if (!RECEIPT.includes(file)) {
    refuse('font-mono|uppercase|tracking-[\\w.[\\]-]+', 'only a receipt is set like that');
    refuse('font-(?:bold|extrabold|black)', 'font-semibold is the strongest');
    if (!READ_FROM_AFAR.includes(file)) {
      for (const heading of source.matchAll(/<(?:motion\.)?h[1-6]\b/g)) {
        const tag = openingTag(source, heading.index);
        if (!/page-title|section-title|sr-only|sectionClass/.test(tag)) {
          report(heading.index, 'a heading that is neither a page-title nor a section-title');
        }
      }
    }
  }

  for (const tag of source.matchAll(/<(?:motion\.)?(button|select|input)\b/g)) {
    const attributes = openingTag(source, tag.index);
    // A tick box is as big as src/index.css makes it; its label is what gets pressed.
    const isTickBox = /type="(?:checkbox|radio)"/.test(attributes);
    for (const match of attributes.matchAll(
      /(?<![\w-])(?:h|size)-(?:\d[\d.]*|\[[^\]]+\])(?![\w%/])/g,
    )) {
      if (!isTickBox)
        report(tag.index, `${match[0]} on something that is pressed: use -touch, -main or -key`);
    }
    for (const match of attributes.matchAll(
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

/** The longest time named in a CSS value, in milliseconds. */
function longest(value) {
  return Math.max(
    0,
    ...[...value.matchAll(/([\d.]+)(ms|s)\b/g)].map(
      (m) => Number(m[1]) * (m[2] === 's' ? 1000 : 1),
    ),
  );
}

/** The source with its comments blanked out, line for line, so that they can name what is not allowed. */
function withoutComments(source) {
  return source.replace(/\/\*[\s\S]*?\*\/|(?<=^|\s)\/\/.*$/gm, (comment) =>
    comment.replace(/[^\n]/g, ' '),
  );
}

/** A template with what is inside each `${…}` blanked out, so that only its own text is left. */
function withoutCode(template) {
  let depth = 0;
  return [...template]
    .map((character, i) => {
      if (character === '{' && (depth > 0 || template[i - 1] === '$')) return depth++ ? ' ' : '{';
      if (character === '}' && depth > 0) return --depth ? ' ' : '}';
      return depth > 0 ? ' ' : character;
    })
    .join('');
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
  console.error(`\n${problems.length} place(s) do not follow the look in src/index.css.`);
  process.exit(1);
}
console.log(`One look in all ${files.length} files.`);
