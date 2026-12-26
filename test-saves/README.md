# Thermal solver profiling

Run `npm run profile:solver` to profile every JSON save in this folder. The harness loads saves through the application's save migration and deserialization path.

```sh
npm run profile:solver -- --save test-saves/Actual_Propagation_Test_save.json --runs 10 --warmup 3
npm run profile:solver -- --cold --json
npm run profile:solver -- --strict
```

The default report uses the warm flow cache. `--cold` clears the flow cache before each solve. `--strict` exits with a failure when a save does not converge. Invalid saves and non-finite results fail regardless. Custom data overrides are currently unsupported.

The median pipeline time is measured without profiling. Stage timings come from separate instrumented runs and may be slower. Inclusive time includes nested stages. Exclusive time excludes them. Stage medians are calculated independently and may not add up exactly.

The generated saves are derived from the two supplied saves. The nitrogen ring joins four copies through matching ports. The shared-branch case adds cross connections between three copies. The cryogenic ring joins three large plants. Regenerate these files with `npm run generate:thermal-saves`. This overwrites only the three `generated-*.json` files.

Some saves deliberately expose coupling cycles. A finite result with `converged: false` is useful diagnostic evidence and should be investigated before using it as a correctness baseline.

The `challenge-*.json` saves cover interconnected exchangers, shared coolant, a 135-node branching plant, a heating loop and temperatures around an outlet limit. The generator uses the supplied saves, including `constantly_heating_save.json`. Run `npm run generate:thermal-saves` to regenerate them. These files are interactive profiling fixtures and are excluded from automated recipe-specific tests.
