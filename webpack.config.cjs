const pkg = require("./package.json");
const webpack = require('webpack');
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
          new TerserPlugin({ extractComments: false }),
        ],
      },
      plugins: [
        new webpack.BannerPlugin({ banner: makeBanner(type) }),
      ],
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

// One-line banner from package.json metadata. The full license text ships as LICENSE.md.
function makeBanner(type) {
  return `${pkg.name} (${type}) v${pkg.version} | ${pkg.license} | ${pkg.homepage}\n` +
    `A fork of abcjs (https://github.com/paulrosen/abcjs) by Paul Rosen, Gregory Dyke and contributors.`;
}
