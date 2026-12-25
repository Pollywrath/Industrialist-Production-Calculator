# Repository rules

## Scope

- Do what was asked. Report other problems instead of fixing them.

## Architecture

- Put code in the folder for its function. See the code map in `README.md`.
- `utils` is only for code that is not specific to one feature or recipe.

## File size

- Split files by responsibility. Aim for under 500 lines of code per file.
- Do not add to files that are already far over, such as the C++ wrapper, the Pixi renderer and large stores.
- Those files are to be refactored into smaller files over time.
- Special recipe files are exempt.

## Special recipes

- A special recipe file groups the recipes for one machine or subcategory. Keep each recipe's machine-specific formulas and data in that versioned `special_recipes` file; do not put recipe models in `utils/` or another folder.
- Recipes grouped in the same file may share local constants, pure helpers and factories. Do not import formulas, constants or recipe data from another special-recipe file.
- Recipes may import shared core modules used across app features or recipe groups: types, lookup, precision, linked flow, recipe power, and unit formatting. Keep narrow recipe-family models in the versioned special-recipe group that uses them.

## Special recipe form

- File order: imports, types and constants, formula functions, base recipes, settings and thermal declarations, special recipe definitions, exports.
- Each special recipe has one `base` containing its identity and default recipe data. Grouped recipes may map shared base data into definitions.
- Name each individual recipe definition and export with its exact recipe ID. Grouped arrays may use a machine or subcategory name.
- Optional `compute(context, base)` returns only overrides. Returned port arrays replace the entire corresponding base array. Never mutate the base or its nested data.
- Keep the disconnected base valid, including wildcard products where applicable. Define setting defaults in `settings`.
- Keep metadata, `settings`, `thermal` and `compute` on the special recipe. Export definitions and required public helpers at the end of the file.
- `thermal` declares `inlets` (input index to manual setting) and optional `requirements` (min and max per inlet). Leave it out if temperature has no effect.
- A requirement may be a number or a resolver. Resolvers take `{ settings, temperatures, helpers, inputIndex, productId }`, so bounds can depend on other effective inlet temperatures and connected products.
- `compute` takes `{ settings, temperatures, helpers }` and the read-only base. It may override the name and calculated recipe fields. Identity and machine ID come from `base`.
- `settings` keeps manual values. `temperatures` uses the connected value when available and the manual setting otherwise. Connected values are passed through raw, including values outside declared bounds. Bounds validate and filter inputs; they do not clamp values passed to `compute`.
- Do not write temperatures into settings.
- Temperature-dependent setting labels and maximums, and autocomplete callbacks, receive the same effective temperature context.
- Defaults exist only in `settings`.
- `compute` is pure.
- Express discontinuities such as boiling in recipe calculations. Do not add separate mode metadata.
- Keep setting names and port numbers stable. A change needs a save migration.

## Game versions

- Core mechanics apply to every version.
- Version differences live in that version's data, manifest and special recipes. These include:
  - products, machines, recipes, special recipes and researches
  - categories and subcategories
  - difficulties and game modes
  - research unlocks and blocks by difficulty and game mode
  - pollution modifiers and other version mechanics
- Core code reads these differences from version data. It does not check version numbers.
- A version inherits from its parent unless it overrides it. Changing a parent also changes its children.
- To change only the parent, first override the old behavior in the child.
- Check core changes against every version.

## Tests

- Test core infrastructure only. Use made-up recipes where one is needed.
- No tests for individual recipes. Existing ones are to be removed.
- Each test must catch a realistic failure.

## Data safety

- A failed read or write never overwrites existing saves or autosaves.
- Migrate old saves. Reject unknown or newer data. Never drop it or fill it with defaults.

## App behavior

- A rejected action changes nothing, including undo history.
- One user action is one undo step.
- Both canvases change the graph through the same app actions.

## Calculations

- Node and connection order must not change results.
- Take tolerances and rounding from `src/utils/precision.ts`. The C++ wrapper follows the same rules.
- Boiler and heat exchanger stream rates come from settings, not neighboring flows.

## Performance

- The React Compiler handles memoization. Do not add `useMemo` or `useCallback`.
- The compiler does not optimize Pixi drawing or solver code. Check their performance directly.

## Canvas

- Account for culling, visibility and overlap.
- Keep Pixi and React Flow at parity.

## Style

- No gradients, shadows, scale effects or raw colors. Use theme tokens and CSS Modules.
- No new animations, transitions, inline styles or other cosmetics beyond what `tools/check-design-rules.mjs` and its baseline allow.
- Do not add baseline entries without approval.

## Text

- Use plain, standard wording.
- Keep to labels, important information and needed descriptions.
- Do not add anything that was not asked for.

## Docs

- Update `README.md` when the structure or calculation flow changes.
- Credit new third-party assets and formulas in `ATTRIBUTIONS.md`.

## Before finishing

- Lint, format check, design rules check, build and tests pass.
- If the C++ wrapper changed, rebuild and smoke test the WASM bundle.
