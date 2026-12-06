const { withProjectBuildGradle } = require('expo/config-plugins');

module.exports = function withNativeBuildFlags(config) {
  return withProjectBuildGradle(config, (project) => {
    const statement = "apply from: new File(rootDir, '../plugins/native-flags.gradle')";
    const source = project.modResults.contents.split('\n').filter(line => line.trim() !== statement).join('\n');
    const firstRootPlugin = source.search(/^apply plugin:/m);
    if (firstRootPlugin < 0) {
      throw new Error('Review the generated Android root build before installing native flags.');
    }
    project.modResults.contents = source.slice(0, firstRootPlugin) +
      statement + '\n' + source.slice(firstRootPlugin).trimEnd() + '\n';
    return project;
  });
};
