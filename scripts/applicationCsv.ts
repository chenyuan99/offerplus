import { readFileSync, realpathSync } from 'node:fs';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';

/** A deliberate shell redirection ("-") can import a file from outside the checkout. */
export function readApplicationCsv(input: string, projectRoot: string): string {
  if (input === '-') return readFileSync(0, 'utf8');

  const root = realpathSync(projectRoot);
  const file = realpathSync(resolve(input));
  const local = relative(root, file);
  if (local === '..' || local.startsWith('..' + sep) || isAbsolute(local) || extname(file).toLowerCase() !== '.csv') {
    throw new Error('Choose a CSV inside the project or pass - to read CSV from standard input.');
  }
  return readFileSync(file, 'utf8');
}
