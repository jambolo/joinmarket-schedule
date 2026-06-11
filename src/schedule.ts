#!/usr/bin/env node
// Creates and explains joinmarket schedule files
//
// Syntax:
//
//    schedule create [--input <file>] [--output <file>]
//    schedule step [--mixdepth <M>] [--portion <0-1>] [--counterparties <N>] [--address <address>] [--wait <time>]
//                  [--rounding <0-16>] [--json] [--output <file>]
//    schedule explain [--json] [--input <file>] [--output <file>]
//
// Commands:
//
//    create -   Creates a schedule based on json input
//    step -     Creates a step
//    explain -  Explains the schedule
//
// See https://github.com/JoinMarket-Org/joinmarket-clientserver/blob/master/docs/tumblerguide.md#schedules-transaction-lists
// for a more complete explanation of the schedule items.

import fs from 'node:fs';
import { pathToFileURL } from 'node:url';
import Papa from 'papaparse';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';

const BLOCK_TIME = 10; // Average block time, used to compute how long the tumble will take

// 1 = completed, string = unconfirmed txid, anything else = not started
export type StepState = number | string | null | undefined;

export interface Step {
  mixdepth: number;
  portion: number;
  counterparties: number;
  address: string;
  wait: number;
  rounding: number;
}

export interface ExplainedStep extends Step {
  completed: boolean;
  txid?: string;
}

interface Arguments extends Step {
  _: Array<string | number>;
  input?: string;
  output?: string;
  json: boolean;
  amtmixdepths: number;
}

export function explainStep(i: number, s: Step, state: StepState, amtmixdepths: number, json: boolean): ExplainedStep | string {
  const { mixdepth, portion, counterparties, address, wait, rounding } = s;
  if (json) {
    return {
      mixdepth,
      portion,
      counterparties,
      address,
      wait,
      rounding,
      completed: state === 1,
      ...(typeof state === 'string' ? { txid: state } : {}),
    };
  }

  let text = `${i}: Send `;
  if (portion >= 1) {
    text += `${portion} satoshis from `;
  } else if (portion !== 0) {
    text += `${Math.round(portion * 100)}% of `;
  }
  text += `mixdepth ${mixdepth} to `;
  switch (address) {
    case 'INTERNAL':
      text += `mixdepth ${(mixdepth + 1) % amtmixdepths}`;
      break;
    case 'addrask':
      text += 'a user-supplied address';
      break;
    default:
      text += `'${address}'`;
  }
  text += ` using ${counterparties} counterparties`;
  if (rounding !== 16) {
    text += `, rounding the amount to ${rounding} places`;
  }
  text += `. Then wait ${wait} minutes after confirmation.`;
  if (state === 1) {
    text += ' (completed)';
  } else if (typeof state === 'string') {
    text += ` (unconfirmed, txid: ${state})`;
  }
  return `${text}\n`;
}

function create(_input: NodeJS.ReadableStream, _output: NodeJS.WritableStream): void {}

function step(args: Arguments, output: NodeJS.WritableStream): void {
  const { mixdepth, portion, counterparties, address, wait, rounding, json } = args;
  output.end(
    json
      ? JSON.stringify({ mixdepth, portion, counterparties, address, wait, rounding, completed: false } satisfies ExplainedStep)
      : `${mixdepth},${portion},${counterparties},${address},${wait},${rounding},0`,
  );
}

export function explain(input: NodeJS.ReadableStream, output: NodeJS.WritableStream, amtmixdepths: number, json: boolean): void {
  let i = 1;
  let finalWaitTime = 0; // Wait time for the final step (tracked so that it can be ignored)
  let expectedTime = 0; // Expected total time for the tumble
  const jsonResult: ExplainedStep[] = [];
  Papa.parse<StepState[]>(input, {
    step: (results) => {
      if (results.data[0] == null) {
        return;
      }
      const [mixdepth, portion, counterparties, address, wait, rounding, state] = results.data as [
        number,
        number,
        number,
        string,
        number,
        number,
        StepState,
      ];
      const explained = explainStep(i, { mixdepth, portion, counterparties, address, wait, rounding }, state, amtmixdepths, json);
      if (json) {
        jsonResult.push(explained as ExplainedStep);
      } else {
        output.write(explained as string);
        expectedTime += BLOCK_TIME + wait;
        finalWaitTime = wait;
        i += 1;
      }
    },
    complete: () => {
      if (json) {
        output.end(JSON.stringify(jsonResult));
        return;
      }
      expectedTime -= finalWaitTime;
      const hours = Math.floor(expectedTime / 60);
      const minutes = Math.round(expectedTime % 60);
      output.end(`Total expected time is ${hours} hours, ${minutes} minutes.\n`);
    },
    error: (error, file) => {
      console.error('error: error=', error, ', file=', file);
    },
    dynamicTyping: true,
  });
}

function parseArgs(): Arguments {
  return yargs(hideBin(process.argv))
    .usage('$0 <command> <options> [--output <file>]')
    .command('create', 'Creates a schedule based on JSON input.', (yargs) =>
      yargs.option('input', {
        type: 'string',
        alias: 'i',
        describe: 'The input file. (default: stdin)',
      }),
    )
    .command('step', 'Creates a step based on options.', (yargs) =>
      yargs
        .option('mixdepth', {
          type: 'number',
          demandOption: true,
          alias: 'm',
          describe: 'The mixdepth for this step.',
        })
        .option('portion', {
          type: 'number',
          default: 0,
          alias: 'p',
          describe: 'The portion of the mixdepth (0 - 1), or the number of satoshis. 0 means sweep.',
        })
        .option('counterparties', {
          type: 'number',
          demandOption: true,
          alias: 'N',
          describe: 'The desired number of counterparties.',
        })
        .option('address', {
          type: 'string',
          default: 'INTERNAL',
          alias: 'a',
          describe: 'The desination address, or "INTERNAL" for the next mixdepth, or "addrask".',
        })
        .option('wait', {
          type: 'number',
          demandOption: true,
          alias: 'w',
          describe: 'The number of minutes to wait after this step has been confirmed.',
        })
        .option('rounding', {
          type: 'number',
          default: 16,
          alias: 'r',
          describe: 'Significant digits the coinjoin amount is rounded to. 16 means no rounding. Ignored if sweeping.',
        })
        .option('json', {
          type: 'boolean',
          default: false,
          alias: 'j',
          describe: 'The output is in JSON form.',
        }),
    )
    .command('explain', 'Explains the steps in a schedule.', (yargs) =>
      yargs
        .option('json', {
          type: 'boolean',
          default: false,
          alias: 'j',
          describe: 'The output is in JSON form.',
        })
        .option('input', {
          type: 'string',
          alias: 'i',
          describe: 'The input file. (default: stdin)',
        })
        .option('amtmixdepths', {
          type: 'number',
          default: 5,
          alias: 'A',
          describe: 'Number of mixdepths ever used in the wallet.',
        }),
    )
    .demandCommand(1, 1)
    .strictCommands()
    .help()
    .version()
    .option('output', {
      type: 'string',
      alias: 'o',
      describe: 'The output file. (default: stdout)',
    })
    .check((rawArgv) => {
      const argv = rawArgv as unknown as Arguments;
      if (argv._[0] === 'step') {
        if (argv.mixdepth < 0) {
          throw new Error(`${argv.mixdepth} is not a valid mixdepth`);
        }
        if (argv.portion < 0 || (argv.portion > 1 && !Number.isInteger(argv.portion))) {
          throw new Error('The portion must be a number between 0 and 1 (inclusive) or an integer.');
        }
        if (argv.counterparties < 1 || !Number.isInteger(argv.counterparties)) {
          throw new Error('The number of counterparties must be an integer greater than 0.');
        }
        if (argv.wait < 0) {
          throw new Error('The wait time cannot be negative.');
        }
        if (argv.rounding < 0 || argv.rounding > 16 || !Number.isInteger(argv.rounding)) {
          throw new Error('The rounding must be an integer between 0 and 16 (inclusive).');
        }
      }
      if (argv._[0] === 'explain' && (argv.amtmixdepths < 5 || !Number.isInteger(argv.amtmixdepths))) {
        throw new Error('The number of mixdepths must be an integer greater than 5 (the default).');
      }
      return true;
    })
    .parseSync() as unknown as Arguments;
}

function exitOnError<T extends NodeJS.EventEmitter>(stream: T): T {
  return stream.on('error', (error: Error) => {
    console.error(error);
    process.exit(1);
  });
}

function main(): void {
  const args = parseArgs();
  const input: NodeJS.ReadableStream = args.input != null ? exitOnError(fs.createReadStream(args.input)) : process.stdin;
  const output: NodeJS.WritableStream = args.output != null ? exitOnError(fs.createWriteStream(args.output)) : process.stdout;

  switch (args._[0]) {
    case 'create':
      create(input, output);
      break;
    case 'step':
      step(args, output);
      break;
    case 'explain':
      explain(input, output, args.amtmixdepths, args.json);
      break;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
