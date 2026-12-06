/**
 * Jest transform for dependencies that ship only as ES modules.
 *
 * ts-jest turns their import/export into CommonJS but leaves `import.meta`
 * as it is, which CommonJS cannot parse. This swaps `import.meta.url` for the
 * file URL of the module first, then hands the source to ts-jest.
 */
// Jest loads transformers with require(), so this file stays CommonJS.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { TsJestTransformer } = require('ts-jest');

const IMPORT_META_URL = /\bimport\.meta\.url\b/g;
const FILE_URL = "require('url').pathToFileURL(__filename).href";

const rewrite = (source) => source.replace(IMPORT_META_URL, FILE_URL);

module.exports = {
  createTransformer(options) {
    const tsJest = new TsJestTransformer(options);
    return {
      canInstrument: false,
      process: (source, file, config) => tsJest.process(rewrite(source), file, config),
      getCacheKey: (source, file, config) => tsJest.getCacheKey(rewrite(source), file, config),
    };
  },
};
