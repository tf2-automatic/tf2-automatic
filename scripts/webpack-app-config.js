const { NxAppWebpackPlugin } = require('@nx/webpack/app-plugin');

process.env.NODE_ENV ||= 'production';
const production = process.env.NX_TASK_TARGET_CONFIGURATION === 'production';

/** Webpack config shared by the apps, paths are relative to the app. */
module.exports = (app) => ({
  plugins: [
    new NxAppWebpackPlugin({
      target: 'node',
      compiler: 'tsc',
      main: './src/main.ts',
      tsConfig: './tsconfig.app.json',
      outputPath: `../../dist/apps/${app}`,
      // The Docker image runs main.js
      outputHashing: 'none',
      generatePackageJson: true,
      sourceMap: true,
      optimization: production,
      extractLicenses: production,
      skipTypeChecking: process.env.SKIP_TYPE_CHECKING === 'true',
    }),
  ],
});
