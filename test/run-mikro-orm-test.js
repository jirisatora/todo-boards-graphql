const { spawnSync } = require('node:child_process');

const cliArgs = process.argv.slice(2);

const result = spawnSync(
  process.execPath,
  [
    '-r',
    'ts-node/register',
    '-r',
    'tsconfig-paths/register',
    './node_modules/@mikro-orm/cli/cli.js',
    ...cliArgs,
  ],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'test',
    },
  },
);

if (result.error) {
  throw result.error;
}

process.exit(result.status ?? 1);