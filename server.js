require('./scripts/load-env');

const createApp = require('./src/app');
const { startUptimeScheduler } = require('./src/admin/uptime');

const port = Number.parseInt(process.env.PORT || '3000', 10);

if (process.env.NODE_ENV === 'production' && !process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required in production.');
}

if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid PORT value: ${process.env.PORT}`);
}

const server = createApp().listen(port, '0.0.0.0', () => {
    console.log(`Hanvika IT Solutions listening on port ${port}`);
});
const stopUptimeScheduler = startUptimeScheduler();

server.on('error', (error) => {
    console.error('HTTP server failed to start:', error);
    process.exitCode = 1;
});

let isShuttingDown = false;

function shutDown(signal) {
    if (isShuttingDown) {
        return;
    }

    isShuttingDown = true;
    console.log(`Received ${signal}; closing the HTTP server.`);
    stopUptimeScheduler();

    server.close((error) => {
        if (error) {
            console.error('HTTP server failed to close cleanly:', error);
            process.exitCode = 1;
        }
    });
}

process.on('SIGINT', () => shutDown('SIGINT'));
process.on('SIGTERM', () => shutDown('SIGTERM'));