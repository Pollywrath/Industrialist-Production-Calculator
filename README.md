# Industrialist Calculator

Industrialist Calculator is a browser-based production planner for the Roblox
game Industrialist. Build a graph from
recipes, connect inputs and outputs, and inspect production rates, temperatures,
shortages, and excesses. The app also includes machine-count optimization,
recipe autocomplete, editable game data, and local layout saves.

**Live app:** [industrialist-calculator.pages.dev](https://industrialist-calculator.pages.dev/)

## Stack

- TypeScript 6 and React 19, built with Vite 8.
- PixiJS renders the recipe and group graph by default using WebGL, with React Flow
  available as a device fallback and a selectable renderer in Theme Editor.
- Zustand stores canvas, settings, and result state.
- SCIP and SoPlex compiled to WebAssembly run in a browser Worker for ratio
  optimization. The prebuilt bundle is in `public/scip/`.
- IndexedDB stores layouts, autosave state, custom data overrides, and cached
  wiki comparison results. A service worker provides the installable app shell.

## Calculations

The flow pipeline resolves active recipe variants, builds the connected graph,
allocates product flows, and propagates temperatures. Recipes whose settings
depend on connected flow or temperature can trigger additional passes until the
settings settle or the pass limit is reached. See
[`src/solver/solverPipeline.ts`](src/solver/solverPipeline.ts).

Each solve reuses its graph topology and ordinary recipe lookups. Temperature
propagation caches special recipe evaluations only within the current flow
snapshot, so changes in flow also invalidate nonthermal recipe results.
Thermal propagation shares the graph's handle lookup and rebuilds its ordered
components when the effective thermal dependencies change. Inlets with no
positive flow retain their connected-source temperature fallback. The uncached
comparison reconstructs thermal dependencies directly from the edges.
The profiling harness supports `npm run profile:solver -- --compare` to check
cached results against the uncached solver on the saved graphs.

Run `npm run profile:solver -- --memory --runs 5` for a separate memory
profile. Use `--save test-saves/<file>.json` to select a save and `--json`
for raw byte measurements. The report includes heap usage before solving,
after solving, and after garbage collection, estimated JavaScript allocations,
sampled allocation sites, and sampled peak process RSS. RSS includes the harness and its worker, and
sampling can miss short peaks. Allocation estimates exclude native allocations.
Use `--rss-interval-ms` and `--allocation-interval-bytes` to adjust sampling.

  Run `npm run profile:solver -- --cold --runs 3` for fresh-process samples.
  Initialization still builds the game database before each sample. Use
  `--warm-recipes --warmup 2` to clear the flow cache between solves while
  retaining recipe caches. The default also retains the flow cache. Cold timing
  and stage measurements use separate processes. Stage reports include calls
  and time for each special recipe and game version. Memory reports include
  estimated allocation bytes by calculation, normalization, result construction,
  and other work, based on sampled call stacks.

  `npm run generate:recipe-benchmarks` regenerates the coal, boiler, and
  condenser benchmark saves. To compare full solver results against a local
  baseline, run `node tools/compare-solver-baseline.mjs --capture .tmp/solver-baseline`
  before a change and `--compare .tmp/solver-baseline` afterward. Each save is
  solved twice in its own process.
  Recorded timing and memory results are in
  [temperature performance measurements](tools/temperature-performance-results.md).
  Run `node tools/profile-recipe-bounds.mjs` to measure temperature-bound searches
  independently of the solver.

Special recipes keep manual temperatures in their settings and receive effective
inlet temperatures separately. A connected inlet uses its propagated temperature;
otherwise the recipe uses its manual setting. Thermal bounds guide validation and
autocomplete, while recipe calculations receive the raw connected temperature.

The Ratio Optimizer keeps the recipes already on the canvas. Its staged solve
reduces connected-input shortages, then sink excess, then optimizes enabled
metrics in priority order, and finally minimizes fractional machine counts as
a tie-breaker. Complete Production searches for upstream recipes for existing
targets, solves candidate graphs, and verifies the generated graph before
offering a plan. Optimization metrics use Produced Pollution; the dashboard
reports Net Pollution, including reductions.

The native bundle uses a shared precision policy for solver tolerances and
whole-machine rounding. For the native model, payload, rebuild process, and
smoke suite, see [`tools/scip-wasm/README.md`](tools/scip-wasm/README.md).

Linked flows round machine counts using the shared relative integer tolerance.
Values just above an integer outside that tolerance now round up, even when the
previous fixed epsilon would have rounded down. Positive fractional counts round
to at least one machine when a whole count is requested.

## Run locally

Install the dependencies and start Vite from the repository root:

```sh
git clone https://github.com/Pollywrath/Industrialist-Production-Calculator.git
cd Industrialist-Production-Calculator
npm install
npm run dev
```

Available scripts:

```sh
npm run build        # TypeScript project build, then production Vite build
npm run preview      # Serve the production build locally
npm run lint         # ESLint checks for src/
npm run format       # Format source files under src/
npm run format:check # Check source and tooling formatting
npm run check:design-rules # Check CSS and TSX design rules
```

The checked-in WebAssembly bundle is sufficient for local app development.
Docker is required only to rebuild the native solver; follow the instructions in
[`tools/scip-wasm/README.md`](tools/scip-wasm/README.md).

## Code map

| Path                       | Responsibility                                                                    |
| -------------------------- | --------------------------------------------------------------------------------- |
| `src/components/canvas/`   | Shared canvas host plus renderer-specific PixiJS and React Flow views             |
| `src/components/overlays/` | Recipe selector, optimizer, Data Manager, saves, themes, machines, and Help       |
| `src/data/`                | Built-in recipes, machines, products, research, lookups, and special recipe rules |
| `src/solver/`              | Flow and temperature pipeline, balancing, autocomplete, and ratio optimization    |
| `src/stores/`              | Zustand stores for canvas, solver results, settings, and overlays                 |
| `src/persistence/`         | IndexedDB access, autosave, save transformation, and graph merging                |
| `src/tutorials/`           | Guided tutorial steps and tutorial graph definitions                              |
| `functions/api/`           | Wiki data proxy used by the Data Manager comparison view                          |
| `public/scip/`             | Runtime SCIP and SoPlex WebAssembly assets                                        |
| `tools/scip-wasm/`         | Native wrapper, pinned build setup, and smoke tests                               |

## License and data

The application source is licensed under the MIT License; see [LICENSE](LICENSE).
Game data and third-party assets have separate terms documented in
[ATTRIBUTIONS.md](ATTRIBUTIONS.md).
