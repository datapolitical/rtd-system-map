// Compare bytes the live site served with the same file in --source-root.
// Code under public/js is in git, so it must be there and must match.
// Built data (public/data/) is not in git (DESIGN.md, Rule 2), so a fresh
// checkout has none: then the served bytes are the data under test, and the
// result says the comparison was not possible instead of failing the run.
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';

const hash = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

export async function compareToSource(relative, bytes, publicRoot) {
  let expected;
  try {
    expected = await fs.readFile(path.join(publicRoot, relative));
  } catch (error) {
    if (error.code === 'ENOENT' && relative.startsWith('data/')) {
      return { sha256: hash(bytes), bytes: bytes.length, comparedToSource: false, note: 'not in --source-root (built data is not in git); served bytes used' };
    }
    throw error;
  }
  if (hash(bytes) !== hash(expected)) throw new Error(`${relative}: server bytes differ from --source-root`);
  return { sha256: hash(bytes), bytes: bytes.length, comparedToSource: true };
}
