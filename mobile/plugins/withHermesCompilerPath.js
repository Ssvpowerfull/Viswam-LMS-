const { withAppBuildGradle } = require('@expo/config-plugins');

const OLD_HERMES =
  /hermesCommand\s*=\s*new File\(\["node",\s*"--print",\s*"require\.resolve\('react-native\/package\.json'\)"\]\.execute\(null,\s*rootDir\)\.text\.trim\(\)\)\.getParentFile\(\)\.getAbsolutePath\(\)\s*\+\s*"\/sdks\/hermesc\/%OS-BIN%\/hermesc"/;

const NEW_HERMES =
  'hermesCommand = new File(["node", "--print", "require.resolve(\'hermes-compiler/package.json\')"].execute(null, rootDir).text.trim()).getParentFile().getAbsolutePath() + "/hermesc/%OS-BIN%/hermesc"';

/**
 * RN 0.86 ships hermesc in `hermes-compiler`, not `react-native/sdks/hermesc`.
 * Keep that path after `expo prebuild`.
 */
function withHermesCompilerPath(config) {
  return withAppBuildGradle(config, (cfg) => {
    const gradle = cfg.modResults.contents;
    if (gradle.includes("require.resolve('hermes-compiler/package.json')")) {
      return cfg;
    }
    if (OLD_HERMES.test(gradle)) {
      cfg.modResults.contents = gradle.replace(OLD_HERMES, NEW_HERMES);
    }
    return cfg;
  });
}

module.exports = withHermesCompilerPath;
