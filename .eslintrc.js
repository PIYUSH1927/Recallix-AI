module.exports = {
  root: true,
  extends: '@react-native',
  overrides: [
    {
      files: ['backend/**/*.mjs'],
      env: { node: true, es2022: true },
      parserOptions: { ecmaVersion: 'latest', sourceType: 'module' },
    },
  ],
};
