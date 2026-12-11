/** Script arguments, ignoring the `--` separator that pnpm 10+ forwards to the script. */
export function cliArgs(): string[] {
  const args = process.argv.slice(2);
  return args[0] === '--' ? args.slice(1) : args;
}
