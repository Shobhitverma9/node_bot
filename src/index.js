import dotenv from 'dotenv';
import http from 'http';
import { initDb } from './db/postgres.js';
import { startScheduler } from './scheduler/cron.js';
import { startWhatsAppBot } from './bot/whatsapp.js';

dotenv.config();

// Create minimal HTTP server for Render health checks
const PORT = process.env.PORT || 10000;
const server = http.createServer((req, res) => {
    if (req.url === '/healthz' || req.url === '/') {
        res.writeHead(200, { 'Content-Type': 'text/plain' });
        res.end('OK');
    } else {
        res.writeHead(404);
        res.end();
    }
});

server.listen(PORT, '0.0.0.0', () => {
    console.log(`[HTTP] Health check server listening on port ${PORT}`);
});

const startAgent = async () => {
    try {
        console.log('Initializing Deep-Thinking Agent...');

        // 1. Initialize PostgreSQL Database
        await initDb();
        console.log('Database initialized successfully.');

        // 2. Start Autonomous Scheduler
        startScheduler();

        // 3. Connect to WhatsApp
        await startWhatsAppBot();

        console.log('Agent is now running and awaiting commands.');
    } catch (error) {
        console.error('Failed to start agent:', error);
        process.exit(1);
    }
};

startAgent();
