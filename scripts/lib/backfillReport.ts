import { existsSync, lstatSync, mkdirSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/** Report names stay within the runbook directory or an operator-configured output directory. */
export function backfillReportDestination(input: string, root = process.cwd(), configured = process.env.POLICYWATCHER_REPORT_DIR) {
  const name = path.basename(input);
  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,119}\.json$/.test(name) || input.split(/[\\/]/).includes('..')) {
    throw new Error('Invalid backfill JSON report name');
  }
  const supplied = path.dirname(path.resolve(root, input));
  const documented = path.resolve(root, 'artifacts', 'document-evidence');
  const directories = [documented, tmpdir(), ...(configured ? [path.resolve(configured)] : [])];
  const destination = directories.find(directory => path.resolve(directory) === supplied ||
    (existsSync(directory) && existsSync(supplied) && realpathSync(directory) === realpathSync(supplied)));
  if (!destination) throw new Error('Set POLICYWATCHER_REPORT_DIR to the intended report directory');
  if (destination === documented) {
    for (const directory of [path.dirname(documented), documented]) {
      if (existsSync(directory) && lstatSync(directory).isSymbolicLink()) throw new Error('Report directory is a symbolic link');
      mkdirSync(directory, { recursive: true, mode: 0o700 });
    }
  }
  const directory = realpathSync(destination);
  const target = path.join(directory, name);
  if (path.dirname(target) !== directory || existsSync(target)) throw new Error('Report destination must be a new file');
  return target;
}

export function writeBackfillReport(destination: string, report: unknown) {
  writeFileSync(destination, JSON.stringify(report, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
}
