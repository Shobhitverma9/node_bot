import { pipeline } from '@xenova/transformers';

let embedderClient = null;

const getEmbedder = async () => {
    if (!embedderClient) {
        console.log("Loading local embeddings model (all-MiniLM-L6-v2)...");
        embedderClient = await pipeline('feature-extraction', 'Xenova/all-MiniLM-L6-v2');
        console.log("Local embeddings model loaded successfully.");
    }
    return embedderClient;
};

/**
 * Generates vector embeddings locally using standard transformers.
 * Generates a 384-dimensional dense vector.
 */
export const generateEmbedding = async (text) => {
    try {
        const extractor = await getEmbedder();
        const output = await extractor(text, { pooling: 'mean', normalize: true });
        
        // Extract array from Tensor
        return Array.from(output.data);
    } catch (error) {
        console.error("Local embedding generation failed:", error);
        return null;
    }
};
