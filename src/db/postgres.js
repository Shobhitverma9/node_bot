import pg from 'pg';
import dotenv from 'dotenv';

dotenv.config();

const { Pool } = pg;

// We will use DATABASE_URL from .env (e.g. Supabase connection string)
const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
    console.error("WARNING: DATABASE_URL is not set in your .env file!");
}

const pool = new Pool({
    connectionString,
    // Add SSL support for Supabase/Heroku cloud connections
    ssl: connectionString ? { rejectUnauthorized: false } : false
});

export const initDb = async () => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        // 1. Session Auth table (for stateless Baileys session storage)
        await client.query(`CREATE TABLE IF NOT EXISTS auth_state (
            id VARCHAR(255) PRIMARY KEY,
            value TEXT NOT NULL
        )`);

        // 2. Conversation Logs table
        await client.query(`CREATE TABLE IF NOT EXISTS conversation_logs (
            id SERIAL PRIMARY KEY,
            timestamp TIMESTAMPTZ DEFAULT NOW(),
            participant VARCHAR(255),
            role VARCHAR(50),
            message TEXT
        )`);

        // 3. Semantic Memory table
        await client.query(`CREATE TABLE IF NOT EXISTS semantic_memory (
            id SERIAL PRIMARY KEY,
            participant VARCHAR(255),
            fact TEXT,
            embedding TEXT, 
            created_at TIMESTAMPTZ DEFAULT NOW()
        )`);

        // 4. Task Memory table
        await client.query(`CREATE TABLE IF NOT EXISTS task_memory (
            id SERIAL PRIMARY KEY,
            participant VARCHAR(255),
            task_type VARCHAR(100),
            description TEXT,
            status VARCHAR(50) DEFAULT 'pending',
            due_date TIMESTAMPTZ,
            created_at TIMESTAMPTZ DEFAULT NOW()
        )`);

        await client.query('COMMIT');
        console.log('PostgreSQL database initialized and tables verified.');
    } catch (error) {
        await client.query('ROLLBACK');
        console.error('Failed to initialize PostgreSQL database:', error);
        throw error;
    } finally {
        client.release();
    }
};

export const logMessage = async (participant, role, message) => {
    const query = `INSERT INTO conversation_logs (participant, role, message) VALUES ($1, $2, $3) RETURNING id`;
    const res = await pool.query(query, [participant, role, message]);
    return res.rows[0].id;
};

export const getRecentContext = async (participant, limit = 10) => {
    const query = `SELECT role, message FROM conversation_logs WHERE participant = $1 ORDER BY timestamp DESC LIMIT $2`;
    const res = await pool.query(query, [participant, limit]);
    return res.rows.reverse();
};

export const getPendingTasks = async () => {
    const query = `SELECT * FROM task_memory WHERE status = 'pending'`;
    const res = await pool.query(query);
    return res.rows;
};

// Export raw pool connection for direct queries (like in auth.js)
export { pool as db };
export default pool;
