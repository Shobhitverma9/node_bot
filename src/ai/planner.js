import { deepThink } from './llm.js';
import { storeSemanticMemory } from './memory.js';
import db from '../db/postgres.js';

/**
 * Orchestrates the deep thinking process asynchronously.
 * Extracts memories and tasks from the conversation context.
 */
export const runPlanner = async (participant, fullContext) => {
    const prompt = `You are the "Operational Brain" for a WhatsApp Agent.
Analyze the following conversation. If there are new user facts/preferences, extract them.
If there are new tasks/reminders requested, extract them.
Return ONLY valid JSON in this structure:
{
    "extracted_facts": [ "User likes their coffee black", "User's dog is named Max" ],
    "tasks": [ { "task_type": "reminder", "description": "Call mom at 5 PM", "due_date": "ISO8601 or null" } ]
}

Conversation:
${fullContext.map(c => `${c.role}: ${c.message}`).join('\n')}`;

    // Expecting JSON schema reply
    const analysis = await deepThink(prompt, true);

    if (analysis) {
        console.log(`[Planner] Deep Think Analysis for ${participant}:`, analysis);

        // Process Extracted Facts (Semantic Memory)
        if (analysis.extracted_facts && Array.isArray(analysis.extracted_facts)) {
            for (const fact of analysis.extracted_facts) {
                console.log(`[Planner] Storing new memory: ${fact}`);
                await storeSemanticMemory(participant, fact);
            }
        }

        // Process Tasks (Task Memory)
        if (analysis.tasks && Array.isArray(analysis.tasks)) {
            for (const task of analysis.tasks) {
                console.log(`[Planner] Saving new task: ${task.description}`);
                await db.query(`INSERT INTO task_memory (participant, task_type, description, due_date) VALUES ($1, $2, $3, $4)`,
                    [participant, task.task_type, task.description, task.due_date || null]
                );
            }
        }
    }
};
