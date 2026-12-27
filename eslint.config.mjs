import globals from 'globals'
export default [
  {
    files: ['**/*.mjs', 'assets/*.js'],
    languageOptions: { globals: { ...globals.node, ...globals.browser } },
    rules: {
      'no-undef': 'error',
      'no-unused-vars': 'error',
      'no-unreachable': 'error',
    },
  },
]
