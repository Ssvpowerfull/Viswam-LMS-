module.exports = function (api) {
  api.cache(true);
  const plugins = [];

  // Strip console.* from production JS — keeps JS thread free of debug I/O.
  if (process.env.NODE_ENV === 'production' || process.env.BABEL_ENV === 'production') {
    plugins.push([
      'transform-remove-console',
      { exclude: ['error', 'warn'] },
    ]);
  }

  return {
    presets: [require.resolve('babel-preset-expo')],
    plugins,
  };
};
