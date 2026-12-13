const { transformSync } = require('@swc/core');

// Compiles an ESM-only dependency to CommonJS for Jest, including `import.meta`, which ts-jest cannot.
module.exports = {
  process(source, filename) {
    const { code } = transformSync(source, {
      filename,
      configFile: false,
      swcrc: false,
      module: { type: 'commonjs' },
      jsc: { parser: { syntax: 'ecmascript' }, target: 'es2022' },
    });
    return { code };
  },
};
