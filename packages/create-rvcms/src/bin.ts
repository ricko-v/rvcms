import { runCreateCli } from './cli.js';

const exitCode = await runCreateCli(process.argv.slice(2));
if (exitCode !== 0) {
  process.exitCode = exitCode;
}
