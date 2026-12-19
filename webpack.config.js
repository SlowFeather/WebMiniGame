const path = require('path');
const HtmlWebpackPlugin = require('html-webpack-plugin');

module.exports = {
  mode: 'development',
  entry: {
    index: './src/index.ts',
    coast: './src/coast.ts',
    editor: './src/editor.ts',
    life: './src/life.ts',
    brickGame: './src/brickGame.ts'
  },
  output: {
    filename: '[name].js',
    path: path.resolve(__dirname, 'dist'),
    clean: true
  },
  resolve: {
    alias: { 'three$': 'three/webgpu' },
    extensions: ['.ts', '.js']
  },
  module: {
    rules: [
      { test: /\.(glb|webp|woff2|ogg)$/, type: 'asset/resource', generator: { filename: 'assets/[name].[contenthash:8][ext]' } },
      {
        test: /\.ts$/,
        use: 'ts-loader',
        exclude: /node_modules/
      }
    ]
  },
  plugins: [
    new HtmlWebpackPlugin({
      template: 'src/life.html',
      filename: 'life.html',
      chunks: ['life']
    }),
    new HtmlWebpackPlugin({
      template: 'src/editor.html',
      filename: 'editor.html',
      chunks: ['editor']
    }),
    new HtmlWebpackPlugin({
      template: 'src/index.html',
      filename: 'index.html',
      chunks: ['index']
    }),
    new HtmlWebpackPlugin({
      template: 'src/coast.html',
      filename: 'coast.html',
      chunks: ['coast']
    }),
    new HtmlWebpackPlugin({
      template: 'src/brickGame.html',
      filename: 'brickGame.html',
      chunks: ['brickGame']
    })
  ],
  devtool: 'source-map'
};
