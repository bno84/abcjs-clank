const pkg = require("./package.json");
const TerserPlugin = require('terser-webpack-plugin');

module.exports = (env = {} , argv) => {
  const defaults = (argv, type) => {
    const config = {
      target: ['web', 'es5'],
      output: {
        library: {
          amd: 'abcjs',
          root: 'ABCJS',
          commonjs: 'abcjs'
        },
        libraryTarget: 'umd',
        globalObject: 'this',
        filename: argv.mode === 'development' ? `abcjs-${type}.js` : `abcjs-${type}-min.js`,
      },
      devtool: argv.mode === 'development' ? 'source-map' : false,
      module: {
        rules: [
          {
            test: /\.js$/,
            exclude: /node_modules/,
            use: "babel-loader"
          }
        ],
      },
      mode: 'production',
      optimization:{
        minimizer: [
          new TerserPlugin({
            extractComments: {
              filename: '[file].LICENSE',
              condition: /^\*\**!/i,
              banner: makeBanner(type)
            },
          }),
        ],
      }
    }
    return config
  }

  return [
    {
      name: 'basic',
      entry: `./index.js`,
      ...defaults(argv, 'basic')
    }
  ]
};

function makeBanner(type) {
  let banner = `abcjs-clank (${type}) v${pkg.version}, a fork of abcjs. Copyright © 2009-2026 Paul Rosen and Gregory Dyke (https://abcjs.net), Copyright © 2026 bno84 */\n`
  return banner + `/*! For license information please see abcjs-${type}-min.js.LICENSE`;
}
