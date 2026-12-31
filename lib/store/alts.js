/**
 * Guards the `alts:` front matter list used by `_layouts/store-item.html`.
 *
 * A plain YAML scalar containing ": " (or a value that starts with "{" or keeps
 * a literal "\u" escape) stops being a string: the parser turns the line into a
 * mapping and Liquid prints that mapping into the alt attribute, which breaks
 * the HTML. Quoting such a value keeps it a string, so the check reports the
 * line instead of letting a broken alt reach the page.
 */

function frontMatter(yaml) {
  return String(yaml || '').split(/\r?\n/);
}

/** Problems in an `alts:` block; empty array means the block is safe to render. */
function altProblems(yaml) {
  const lines = frontMatter(yaml);
  const problems = [];
  let inAlts = false;
  for (const line of lines) {
    if (/^alts:\s*$/.test(line)) {
      inAlts = true;
      continue;
    }
    if (!inAlts) continue;
    if (/^\S/.test(line)) break;
    if (/^\s*$/.test(line)) continue;
    const item = line.match(/^\s*-\s*(.*)$/);
    if (!item) continue;
    const raw = item[1].trim();
    if (!raw) {
      problems.push('empty alt entry');
      continue;
    }
    if (/^[{[]/.test(raw)) {
      problems.push(`alt looks like JSON/YAML: ${raw}`);
      continue;
    }
    if (/\\u[0-9a-fA-F]{4}/.test(raw)) {
      problems.push(`alt contains a \\u escape: ${raw}`);
      continue;
    }
    const quoted = /^(['"]).*\1$/.test(raw);
    if (!quoted && (/:\s/.test(raw) || /:$/.test(raw))) {
      problems.push(`unquoted alt contains ": " and would parse as a mapping: ${raw}`);
    }
  }
  return problems;
}

module.exports = { altProblems };
