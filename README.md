# joinmarket-schedule

[![CI](https://github.com/jambolo/joinmarket-schedule/actions/workflows/ci.yml/badge.svg)](https://github.com/jambolo/joinmarket-schedule/actions/workflows/ci.yml)
[![codecov](https://codecov.io/gh/jambolo/joinmarket-schedule/branch/develop/graph/badge.svg)](https://codecov.io/gh/jambolo/joinmarket-schedule)

Creates and explains [JoinMarket](https://github.com/JoinMarket-Org/joinmarket-clientserver) schedule files.

A schedule file is a CSV file in which each line describes one coinjoin step of a tumble. See the
[tumbler guide](https://github.com/JoinMarket-Org/joinmarket-clientserver/blob/master/docs/tumblerguide.md#schedules-transaction-lists)
for a complete description of schedule items.

## Installation

```bash
pnpm install
pnpm build
```

The CLI entry point is `dist/schedule.js`, exposed as the `schedule` command.

## Usage

```text
schedule <command> <options> [--output <file>]
```

Commands:

| Command | Description |
| --- | --- |
| `create` | Creates a schedule based on JSON input. (Not yet implemented.) |
| `step` | Creates a single schedule step from options. |
| `explain` | Explains the steps in a schedule in human-readable or JSON form. |

### Global options

These options apply to every command.

| Option | Alias | Type | Default | Description |
| --- | --- | --- | --- | --- |
| `--output` | `-o` | string | stdout | The output file. |
| `--help` | | boolean | | Show help. |
| `--version` | | boolean | | Show the version number. |

## Commands

### `schedule create`

Creates a schedule based on JSON input.

> **Note:** This command is not yet implemented.

| Option | Alias | Type | Default | Description |
| --- | --- | --- | --- | --- |
| `--input` | `-i` | string | stdin | The input file. |

### `schedule step`

Creates a single schedule step and writes it as a CSV line (or as JSON with `--json`). The step is
written with its state set to `0` (not started).

| Option | Alias | Type | Default | Description |
| --- | --- | --- | --- | --- |
| `--mixdepth` | `-m` | number | (required) | The mixdepth for this step. Must be 0 or greater. |
| `--portion` | `-p` | number | `0` | The portion of the mixdepth (0–1), or an integer number of satoshis. `0` means sweep the entire mixdepth. |
| `--counterparties` | `-N` | number | (required) | The desired number of counterparties. Must be an integer greater than 0. |
| `--address` | `-a` | string | `INTERNAL` | The destination address. `INTERNAL` sends to the next mixdepth; `addrask` prompts the user for an address at run time. |
| `--wait` | `-w` | number | (required) | The number of minutes to wait after this step has been confirmed. Cannot be negative. |
| `--rounding` | `-r` | number | `16` | Significant digits the coinjoin amount is rounded to, an integer from 0 to 16. `16` means no rounding. Ignored when sweeping. |
| `--json` | `-j` | boolean | `false` | Output the step in JSON form instead of CSV. |

#### Step examples

Sweep mixdepth 0 to the next mixdepth using 9 counterparties, then wait 20 minutes:

```bash
schedule step --mixdepth 0 --counterparties 9 --wait 20
```

```text
0,0,9,INTERNAL,20,16,0
```

Send 25% of mixdepth 1, rounded to 5 significant digits, using short aliases:

```bash
schedule step -m 1 -p 0.25 -N 8 -w 40 -r 5
```

```text
1,0.25,8,INTERNAL,40,5,0
```

Send a fixed amount of 1,000,000 satoshis from mixdepth 3 to an external address:

```bash
schedule step -m 3 -p 1000000 -N 6 -a bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh -w 0
```

```text
3,1000000,6,bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh,0,16,0
```

Output the step as JSON and append it to a file:

```bash
schedule step -m 0 -N 9 -w 20 --json --output step.json
```

```json
{ "mixdepth": 0, "portion": 0, "counterparties": 9, "address": "INTERNAL", "wait": 20, "rounding": 16, "completed": false }
```

### `schedule explain`

Reads a schedule and explains each step in plain English, followed by the total expected time for
the tumble. With `--json`, outputs a JSON array of step objects instead.

| Option | Alias | Type | Default | Description |
| --- | --- | --- | --- | --- |
| `--input` | `-i` | string | stdin | The input file. |
| `--amtmixdepths` | `-A` | number | `5` | The number of mixdepths ever used in the wallet. Must be an integer of at least 5. Used to compute the destination mixdepth of `INTERNAL` steps, which wraps around: `(mixdepth + 1) % amtmixdepths`. This corresponds to the `max_mixdepth` value in the JoinMarket wallet. |
| `--json` | `-j` | boolean | `false` | Output the explanation in JSON form. |

Empty input lines are ignored. The total expected time assumes an average block time of 10 minutes
per step plus each step's wait time; the wait time of the final step is excluded.

#### Explain examples

Given the schedule file `example.schedule`:

```text
0,0,9,INTERNAL,20,16,1
1,0.25,8,INTERNAL,40,5,0
2,0,7,addrask,30,16,0
3,1000000,6,bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh,0,16,0
```

Explain it:

```bash
schedule explain --input example.schedule
```

```text
1: Send mixdepth 0 to mixdepth 1 using 9 counterparties. Then wait 20 minutes after confirmation. (completed)
2: Send 25% of mixdepth 1 to mixdepth 2 using 8 counterparties, rounding the amount to 5 places. Then wait 40 minutes after confirmation.
3: Send mixdepth 2 to a user-supplied address using 7 counterparties. Then wait 30 minutes after confirmation.
4: Send 1000000 satoshis from mixdepth 3 to 'bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh' using 6 counterparties. Then wait 0 minutes after confirmation.
Total expected time is 2 hours, 10 minutes.
```

Read from stdin and write the explanation to a file:

```bash
schedule explain --output explanation.txt < example.schedule
```

Explain as JSON, for a wallet with 6 mixdepths:

```bash
schedule explain -i example.schedule -A 6 --json
```

```json
[
  { "mixdepth": 0, "portion": 0, "counterparties": 9, "address": "INTERNAL", "wait": 20, "rounding": 16, "completed": true },
  { "mixdepth": 1, "portion": 0.25, "counterparties": 8, "address": "INTERNAL", "wait": 40, "rounding": 5, "completed": false },
  { "mixdepth": 2, "portion": 0, "counterparties": 7, "address": "addrask", "wait": 30, "rounding": 16, "completed": false },
  { "mixdepth": 3, "portion": 1000000, "counterparties": 6, "address": "bc1qxy2kgdygjrsqtzq2n0yrf2493p83kkfjhx0wlh", "wait": 0, "rounding": 16, "completed": false }
]
```

A step that has been broadcast but not yet confirmed carries its txid:

```json
{ "mixdepth": 1, "portion": 0, "counterparties": 8, "address": "INTERNAL", "wait": 40, "rounding": 16, "completed": false, "txid": "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855" }
```

## Schedule file format

Each non-empty line is one step with seven comma-separated fields:

```text
mixdepth,portion,counterparties,address,wait,rounding,state
```

| Field | Description |
| --- | --- |
| `mixdepth` | The source mixdepth. |
| `portion` | A fraction of the mixdepth (0–1), an integer number of satoshis, or `0` to sweep. |
| `counterparties` | The desired number of counterparties. |
| `address` | A destination address, `INTERNAL` (next mixdepth), or `addrask` (prompt for an address). |
| `wait` | Minutes to wait after the step is confirmed. |
| `rounding` | Significant digits to round the amount to; `16` means no rounding. |
| `state` | `1` = completed, a txid = broadcast but unconfirmed, anything else (typically `0`) = not started. |
