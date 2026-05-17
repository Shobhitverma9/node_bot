import db from '../db/postgres.js';
import { generateEmbedding } from './embeddings.js';

/**
 * Stores a new extracted fact into the semantic memory with its vector embedding.
 */
export const storeSemanticMemory = async (participant, fact) => {
    try {
        const embedding = await generateEmbedding(fact);
        if (!embedding) return false;

        const embeddingJson = JSON.stringify(embedding);

        const res = await db.query(
            `INSERT INTO semantic_memory (participant, fact, embedding) VALUES ($1, $2, $3) RETURNING id`,
            [participant, fact, embeddingJson]
        );
        return res.rows[0].id;
    } catch (error) {
        console.error("Error storing semantic memory:", error);
        return false;
    }
};

/**
 * Basic cosine similarity calculation between two vectors
 */
const cosineSimilarity = (vecA, vecB) => {
    let dotProduct = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < vecA.length; i++) {
        dotProduct += vecA[i] * vecB[i];
        normA += vecA[i] * vecA[i];
        normB += vecB[i] * vecB[i];
    }
    return dotProduct / (Math.sqrt(normA) * Math.sqrt(normB));
};

/**
 * Retrieve the top K most relevant memories for a given query
 */
export const retrieveRelevantMemories = async (participant, query, limit = 3) => {
    try {
        const queryEmbedding = await generateEmbedding(query);
        if (!queryEmbedding) return [];

        const res = await db.query(
            `SELECT id, fact, embedding FROM semantic_memory WHERE participant = $1`,
            [participant]
        );
        
        const rows = res.rows;

        const scoredMemories = rows.map(row => {
            const rowEmbedding = JSON.parse(row.embedding);
            const score = cosineSimilarity(queryEmbedding, rowEmbedding);
            return { fact: row.fact, score };
        });

        // Sort by similarity descending
        scoredMemories.sort((a, b) => b.score - a.score);
        
        // Return top K facts
        return scoredMemories.slice(0, limit).map(m => m.fact);
    } catch (error) {
        console.error("Error retrieving relevant memories:", error);
        return [];
    }
};
