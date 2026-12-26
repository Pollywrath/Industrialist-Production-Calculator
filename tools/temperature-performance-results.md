# Temperature performance measurements

Windows, Node 24.15.0. Values show original machine models → optimized machine models.
Both copies use the same optimized shared recipe lookup to isolate model changes.
Full pre-change solver outputs matched on the original 14 saves, including a
second solve in each process. The additional 1.1 condenser save also matched
the reference machine model.

Warm measurements use three runs after one warmup, with the flow cache cleared
between solves and recipe caches retained. Cold measurements use one fresh process
per sample. Database initialization runs before the sample and can populate recipe
caches. Timing and allocation profiling run separately. RSS includes the Node
process and profiler worker. Allocation and RSS are sampled estimates. Heap deltas
are noisy and three warm runs cannot establish long-term retention.

## Warm recipe cache

| Save                                |       Time ms | Allocated MiB | Peak RSS MiB | Post-GC heap delta KiB |
| ----------------------------------- | ------------: | ------------: | -----------: | ---------------------: |
| Actual_Propagation_Test_save        |   97.5 → 86.7 |   22.7 → 16.4 |    256 → 242 |             -148 → -60 |
| benchmark-boilers-1.0               |    10.1 → 9.7 |     2.7 → 2.5 |    253 → 242 |             -100 → -67 |
| benchmark-boilers-1.1               |     6.3 → 8.3 |     1.9 → 1.6 |    253 → 244 |                13 → -4 |
| benchmark-coal-plants               | 110.6 → 110.1 |   31.2 → 22.6 |    263 → 257 |                25 → 23 |
| benchmark-condensers-1.1            |   33.5 → 40.3 |     8.6 → 8.3 |    222 → 233 |            -226 → -192 |
| challenge-interconnected-exchangers |   53.4 → 50.9 |   14.7 → 14.4 |    263 → 256 |                68 → 75 |
| challenge-large-branching           | 236.8 → 227.4 |   79.4 → 64.2 |    266 → 280 |              115 → 122 |
| challenge-runaway-heating           |    9.3 → 10.0 |     2.2 → 2.5 |    263 → 280 |                18 → 18 |
| challenge-shared-coolant            | 197.4 → 171.6 |   60.8 → 48.6 |    288 → 282 |                72 → 54 |
| challenge-temperature-threshold     |     3.0 → 5.3 |     0.8 → 0.9 |    289 → 282 |                  5 → 5 |
| constantly_heating_save             |   41.7 → 13.8 |    26.0 → 6.1 |    289 → 282 |                  6 → 6 |
| generated-cryogenic-ring            | 152.2 → 138.4 |   52.0 → 41.6 |    289 → 282 |                56 → 94 |
| generated-nitrogen-ring             |   61.2 → 52.8 |   15.7 → 16.5 |    288 → 283 |                37 → 40 |
| generated-nitrogen-shared-branches  |   33.5 → 34.4 |    9.8 → 10.9 |    287 → 281 |                34 → 34 |
| nitrogen_save                       |   16.4 → 14.2 |     4.5 → 4.1 |    287 → 281 |                 6 → 13 |

## Fresh process

| Save                                |       Time ms | Allocated MiB | Peak RSS MiB | Post-GC heap delta KiB |
| ----------------------------------- | ------------: | ------------: | -----------: | ---------------------: |
| Actual_Propagation_Test_save        | 197.1 → 137.2 |   26.1 → 21.5 |    222 → 253 |              402 → 323 |
| benchmark-boilers-1.0               |   38.7 → 43.4 |     3.3 → 3.1 |    221 → 218 |               159 → -5 |
| benchmark-boilers-1.1               |   33.7 → 32.2 |     2.3 → 2.3 |    220 → 252 |                92 → 11 |
| benchmark-coal-plants               | 216.9 → 215.1 |   51.9 → 39.7 |    254 → 254 |              569 → 483 |
| benchmark-condensers-1.1            |   70.0 → 73.5 |    10.4 → 9.0 |    220 → 253 |              259 → 177 |
| challenge-interconnected-exchangers | 133.1 → 106.2 |   15.6 → 15.1 |    222 → 222 |             280 → -640 |
| challenge-large-branching           | 423.4 → 398.6 |   90.1 → 82.0 |    256 → 266 |              525 → 450 |
| challenge-runaway-heating           |   39.5 → 44.8 |     3.3 → 3.1 |    220 → 253 |               156 → 75 |
| challenge-shared-coolant            | 344.1 → 325.2 |   71.4 → 62.1 |    253 → 254 |              496 → 334 |
| challenge-temperature-threshold     |   26.8 → 45.4 |     1.7 → 1.6 |    220 → 233 |               28 → -17 |
| constantly_heating_save             |   75.5 → 59.8 |   27.3 → 12.9 |    234 → 254 |               159 → 74 |
| generated-cryogenic-ring            | 306.0 → 295.4 |   60.3 → 51.6 |    264 → 256 |              462 → 399 |
| generated-nitrogen-ring             | 119.2 → 119.4 |   17.4 → 19.5 |    234 → 235 |              288 → 257 |
| generated-nitrogen-shared-branches  |   97.0 → 85.1 |   11.4 → 11.9 |    221 → 254 |              276 → 190 |
| nitrogen_save                       |   54.7 → 75.8 |     5.4 → 5.5 |    223 → 237 |              204 → 218 |

The largest warm allocation reductions were in the constantly heating, coal plant,
and cryogenic cases. Small timing differences vary between runs. The warm
post-GC heap change across all three runs stayed below 0.3 MiB per save in this
measurement. Reproduce with `npm run profile:solver -- --warm-recipes --runs 3 --warmup 1`
and add `--memory` for allocation measurements. Use `--cold --runs 1` for
fresh-process samples.

## Temperature-bound searches

The separate bound benchmark measures 20,000 calls per sample, with five samples
after warmup. The reference and optimized checksums matched for every case.

| Search | Reference median ms | Optimized median ms |
| --- | ---: | ---: |
| Boiler 1.0 | 20.4 | 7.4 |
| Boiler 1.1 | 203.1 | 12.8 |
| Condenser 1.0 | 182.1 | 39.8 |
| Condenser 1.1 | 183.3 | 35.8 |
