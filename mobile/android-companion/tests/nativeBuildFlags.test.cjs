const assert = require('node:assert/strict');
const { test } = require('node:test');
const withNativeBuildFlags = require('../plugins/withNativeBuildFlags');

async function generateGradle(contents) {
  const config = withNativeBuildFlags({});
  const result = await config.mods.android.projectBuildGradle({
    ...config,
    modRequest: { platform: 'android', modName: 'projectBuildGradle' },
    modResults: { language: 'groovy', contents },
  });
  return result.modResults.contents;
}

test('registers the native flags before Gradle evaluates the root plugins, exactly once', async () => {
  const template = 'buildscript {}\napply plugin: "expo-root-project"\n';
  const generated = await generateGradle(template);
  const lines = generated.trim().split('\n');
  assert.equal(lines[0], 'buildscript {}');
  assert.match(lines[1], /apply from: .*native-flags\.gradle/);
  assert.equal(lines[2], 'apply plugin: "expo-root-project"');
  assert.equal(await generateGradle(generated), generated);
});

test('rejects an unrecognized template before producing a partial Gradle configuration', async () => {
  await assert.rejects(generateGradle('buildscript {}'), /Review the generated Android root build/);
});
