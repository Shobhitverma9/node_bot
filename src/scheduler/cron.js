import cron from 'node-cron';
import db, { getPendingTasks } from '../db/postgres.js';
import { sendMessageToParticipant } from '../bot/whatsapp.js';

export const startScheduler = () => {
    console.log('Starting autonomous scheduler (cron jobs)...');
    
    // Every minute check for pending tasks
    cron.schedule('* * * * *', async () => {
        try {
            const pendingTasks = await getPendingTasks();
            const now = new Date();
            
            for (const task of pendingTasks) {
                if (task.task_type === 'reminder' && task.due_date) {
                    const dueDate = new Date(task.due_date);
                    
                    if (now >= dueDate) {
                        console.log(`[Cron] Executing reminder task ${task.id}: ${task.description}`);
                        
                        await sendMessageToParticipant(task.participant, `⏰ Reminder: ${task.description}`);
                        
                        // Mark task as completed
                        db.query(`UPDATE task_memory SET status = 'completed' WHERE id = $1`, [task.id]);
                    }
                }
            }
        } catch (error) {
            console.error('Error in scheduler job:', error);
        }
    });

    // Keep-alive ping for Render free tier (every 10 minutes)
    if (process.env.PUBLIC_URL) {
        console.log(`[Cron] Keep-alive active. Target: ${process.env.PUBLIC_URL}`);
        cron.schedule('*/10 * * * *', async () => {
            try {
                const response = await fetch(process.env.PUBLIC_URL);
                console.log(`[Cron] Keep-alive ping status: ${response.status}`);
            } catch (error) {
                console.error('[Cron] Keep-alive ping failed:', error.message);
            }
        });
    }

    // Nightly Memory Cleanup/Consolidation
    cron.schedule('0 2 * * *', () => {
        console.log('[Cron] Running nightly tasks...');
        // Future: Delete old conversation logs, re-index embeddings
    });
};
