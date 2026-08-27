import js from '@eslint/js'
import boundaries from 'eslint-plugin-boundaries'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import globals from 'globals'
import tseslint from 'typescript-eslint'

// Tier order, primitive -> composed. A tier may import its own tier plus
// anything earlier in this list, never anything later. `shared` is a peer
// available to every UI tier but may only import itself (no UI dependencies
// allowed in business logic). `app` sits at the top and may import everything.
const TIERS = ['atoms', 'molecules', 'organisms', 'templates', 'pages']
const el = (type) => ({ element: { type } })

export default tseslint.config(
  { ignores: ['dist', 'server', 'e2e/tsconfig.json', 'playwright-report'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
      boundaries,
    },
    settings: {
      'boundaries/elements': [
        { type: 'atoms', pattern: 'src/atoms/*' },
        { type: 'molecules', pattern: 'src/molecules/*' },
        { type: 'organisms', pattern: 'src/organisms/**/*' },
        { type: 'templates', pattern: 'src/templates/*' },
        { type: 'pages', pattern: 'src/pages/**/*' },
        { type: 'shared', pattern: 'src/shared/**/*' },
        { type: 'app', pattern: 'src/app/**/*' },
      ],
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', destructuredArrayIgnorePattern: '^_' },
      ],
      'boundaries/dependencies': [
        'error',
        {
          default: 'disallow',
          policies: [
            { from: el('shared'), allow: [{ to: el('shared') }] },
            ...TIERS.map((tier, i) => ({
              from: el(tier),
              allow: ['shared', ...TIERS.slice(0, i + 1)].map((type) => ({ to: el(type) })),
            })),
            { from: el('app'), allow: ['shared', ...TIERS, 'app'].map((type) => ({ to: el(type) })) },
          ],
        },
      ],
    },
  },
  {
    // Service worker runtime, not part of the app's TS build — its own globals.
    files: ['public/push-handler.js'],
    languageOptions: { globals: globals.serviceworker },
  },
)
