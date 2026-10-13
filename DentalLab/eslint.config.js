import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'
import { defineConfig, globalIgnores } from 'eslint/config'

export default defineConfig([
  globalIgnores(['dist']),
  {
    files: ['**/*.{ts,tsx}'],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    rules: {
      // The pages load Dataverse data on mount and reset their edit form when the
      // selected record changes — both legitimate uses of setState inside an
      // effect. This rule (new in eslint-plugin-react-hooks 7) flags that pattern
      // aggressively, so it is downgraded to a warning here.
      'react-hooks/set-state-in-effect': 'warn',
    },
  },
])
