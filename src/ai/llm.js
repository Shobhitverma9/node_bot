import { GoogleGenAI } from "@google/genai";
import Groq from "groq-sdk";
import dotenv from "dotenv";

dotenv.config();

// Lazily initialize engines to prevent crashes if one key is missing
let geminiClient = null;
let groqClient = null;

const getGemini = () => {
    if (!geminiClient) {
        if (!process.env.GEMINI_API_KEY) {
            throw new Error("GEMINI_API_KEY is not defined in the environment.");
        }
        geminiClient = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    }
    return geminiClient;
};

const getGroq = () => {
    if (!groqClient) {
        if (!process.env.GROQ_API_KEY) {
            throw new Error("GROQ_API_KEY is not defined in the environment.");
        }
        groqClient = new Groq({ apiKey: process.env.GROQ_API_KEY });
    }
    return groqClient;
};

/**
 * Universal Provider-Agnostic LLM Interface
 * messages format: [{ role: 'user'|'assistant'|'system', content: 'text' }]
 */
export const generateReply = async (provider, model, messages, expectJson = false) => {
    try {
        if (provider === 'gemini') {
            const ai = getGemini();
            const config = {};
            if (expectJson) {
                config.responseMimeType = "application/json";
            }

            // Convert chat messages to Gemini's contents format
            const contents = messages.map(m => ({
                role: m.role === 'assistant' ? 'model' : m.role,
                parts: [{ text: m.content }]
            }));

            const response = await ai.models.generateContent({
                model: model,
                contents: contents,
                config
            });
            return response.text;
        }

        if (provider === 'groq') {
            const groq = getGroq();
            const options = {
                model: model,
                messages: messages
            };
            if (expectJson) {
                options.response_format = { type: "json_object" };
            }
            const response = await groq.chat.completions.create(options);
            return response.choices[0].message.content;
        }

        throw new Error(`Unsupported AI Provider: ${provider}`);
    } catch (error) {
        console.error(`[LLM Error] Failed to generate reply via ${provider}:`, error);
        throw error;
    }
};

/**
 * Fast Layer wrapper
 */
export const fastReply = async (context, userMessage) => {
    const provider = process.env.FAST_PROVIDER || 'gemini';
    const model = process.env.FAST_MODEL || 'gemini-2.5-flash';

    // Format context for generic chat completion structure
    const messages = context.map(c => ({
        role: c.role === 'agent' ? 'assistant' : 'user',
        content: c.message
    }));
    messages.push({ role: 'user', content: userMessage });

    // Inject system instructions at the start
    messages.unshift({
        role: 'system',
        content: 'You are a helpful, brief WhatsApp AI Agent. Reply directly and conversationally.'
    });

    return await generateReply(provider, model, messages);
};

/**
 * Deep Thinking Layer wrapper
 */
export const deepThink = async (prompt, expectJson = false) => {
    const provider = process.env.DEEP_PROVIDER || 'gemini';
    const model = process.env.DEEP_MODEL || 'gemini-2.5-pro';

    const messages = [
        { role: 'user', content: prompt }
    ];

    return await generateReply(provider, model, messages, expectJson);
};
