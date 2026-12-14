// ESLint flat config. `pnpm lint` must pass with no errors and no warnings.
import js from '@eslint/js';
import { defineConfig } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig(
	{
		ignores: ['node_modules/', 'tmp/', '.cache/', 'coverage/', 'dist/'],
	},
	{
		linterOptions: {
			reportUnusedDisableDirectives: 'error',
			reportUnusedInlineConfigs: 'error',
		},
	},
	js.configs.recommended,
	// Syntax-only rules for every file. The type-aware rules are only applied
	// to TypeScript below: on plain JavaScript nearly every value is `any`, so
	// their no-unsafe-* rules would only report noise.
	tseslint.configs.recommended,
	// The TypeScript sources also get the strict type-aware rules, with the
	// types from tsconfig.json. The adjustments below apply to them too.
	{
		files: ['index.ts', 'version.ts', 'src/**/*.ts'],
		extends: [tseslint.configs.strictTypeChecked],
		languageOptions: {
			parserOptions: {
				projectService: true,
				tsconfigRootDir: import.meta.dirname,
			},
		},
		rules: {
			// The sources build strings from numbers throughout, such as SVG
			// paths and keys like `"event" + milliseconds`. Numbers turn into
			// strings predictably; other non-strings are still reported.
			'@typescript-eslint/restrict-plus-operands': ['error', {allowNumberAndString: true}],
			'@typescript-eslint/restrict-template-expressions': ['error', {allowNumber: true}],
		},
	},
	{
		rules: {
			// Unused function parameters document callback signatures, as in
			// `function (ev, index)` passed to an event API; only unused
			// variables and imports are reported. An `_` prefix marks
			// deliberately unused bindings.
			'@typescript-eslint/no-unused-vars': ['error', {
				args: 'none',
				caughtErrors: 'none',
				varsIgnorePattern: '^_',
			}],
			// The constructor functions inherited from upstream keep `this`
			// in `self` for their callbacks. Only that name is allowed; it
			// goes away when they become classes.
			'@typescript-eslint/no-this-alias': ['error', {allowedNames: ['self']}],
		},
	},

	// The library: browser ESM.
	{
		files: ['index.{js,ts}', 'version.{js,ts}', 'src/**/*.{js,ts}'],
		languageOptions: {
			sourceType: 'module',
			globals: globals.browser,
		},
	},

	// Tests: classic browser scripts loaded by tests/all.html. They share one
	// global scope, with Mocha, Chai and `window.abcjs` as globals.
	{
		files: ['tests/**/*.js'],
		languageOptions: {
			sourceType: 'script',
			globals: {
				...globals.browser,
				...globals.mocha,
				chai: 'readonly',
				abcjs: 'readonly',
			},
		},
		rules: {
			// Top-level declarations are shared between the scripts, for
			// example the helpers in tests/helpers.js, so only local
			// variables can be reported as unused.
			'@typescript-eslint/no-unused-vars': ['error', {
				vars: 'local',
				args: 'none',
				caughtErrors: 'none',
				varsIgnorePattern: '^_',
			}],
		},
	},

	// The hand-written public declarations inherited from upstream. Their
	// `any` types are part of the published API: replacing them with
	// `unknown` or narrower types would break consumers' type checks. They go
	// away when the types are generated from the TypeScript sources.
	{
		files: ['types/index.d.ts'],
		rules: {
			'@typescript-eslint/no-explicit-any': 'off',
		},
	},

	// Tools: Node ESM.
	{
		files: ['tools/**/*.mjs', 'eslint.config.js'],
		languageOptions: {
			sourceType: 'module',
			globals: globals.node,
		},
	},
	// The oracle's collector runs in the browser page, next to the bundled sides.
	{
		files: ['tools/oracle/collect.js'],
		languageOptions: {
			sourceType: 'script',
			globals: globals.browser,
		},
	},
);
