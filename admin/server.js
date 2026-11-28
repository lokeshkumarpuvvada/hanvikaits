const { spawn } = require('node:child_process');

const nextCli = require.resolve('next/dist/bin/next');
const port = process.env.PORT || '3001';
const child = spawn(
    process.execPath,
    [nextCli, 'start', '--hostname', '0.0.0.0', '--port', port],
    { cwd: __dirname, env: process.env, stdio: 'inherit' },
);

child.on('error', (error) => {
    console.error('Next.js admin server failed to start:', error);
    process.exitCode = 1;
});

child.on('exit', (code) => {
    process.exitCode = code === null ? 1 : code;
});

for (const signal of ['SIGINT', 'SIGTERM']) {
    process.on(signal, () => {
        if (!child.killed) {
            child.kill(signal);
        }
    });
}
