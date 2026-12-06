import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { expect, it } from 'vitest';

it('keeps test-runner configuration outside the production TypeScript program', () => {
  const config = ts.getParsedCommandLineOfConfigFile('tsconfig.json', {}, {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic: diagnostic => {
      throw new Error(ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'));
    },
  });
  const files = config?.fileNames.map(file => resolve(file));
  expect(files).toContain(resolve('src/lib/adminAuth.ts'));
  expect(files).not.toContain(resolve('vitest.config.ts'));
  expect(files).not.toContain(resolve('vitest.web-coverage.config.ts'));
});

it('keeps the project status badges visible and linked to their providers in the README', () => {
  const readme = readFileSync('README.md', 'utf8');
  const badges = [...readme.matchAll(/\[!\[[^\]]*\]\((https?:\/\/[^)]+)\)\]\((https?:\/\/[^)]+)\)/g)]
    .map(match => ({ image: new URL(match[1]), target: new URL(match[2]) }));
  const workflows = ['quality.yml', 'client-compatibility.yml', 'scorecard.yml', 'sonar.yml'];
  for (const workflow of workflows) {
    const target = 'https://github.com/sev7enITA/policywatcher/actions/workflows/' + workflow;
    expect(badges.some(badge => badge.image.origin + badge.image.pathname === target + '/badge.svg'
      && badge.target.href === target), workflow).toBe(true);
  }
  expect(badges.some(({ image, target }) => image.pathname === '/api/project_badges/measure'
    && image.searchParams.get('metric') === 'alert_status' && image.host === 'sonarcloud.io'
    && target.host === 'sonarcloud.io' && target.searchParams.get('id') === 'sev7enITA_policywatcher')).toBe(true);
});
