import makeWASocket, { DisconnectReason } from '@whiskeysockets/baileys';
import pino from 'pino';
import qrcode from 'qrcode-terminal';
import { fastReply } from '../ai/llm.js';
import { runPlanner } from '../ai/planner.js';
import { logMessage, getRecentContext } from '../db/postgres.js';
import { useDbAuthState } from '../db/auth.js';

let sock = null;
const sentMessageIds = new Set();

/**
 * Robust recursive text extraction helper.
 * Unwraps ephemeral, view-once, and caption structures to find raw text.
 */
const extractText = (message) => {
    if (!message) return null;
    if (message.ephemeralMessage?.message) {
        return extractText(message.ephemeralMessage.message);
    }
    if (message.viewOnceMessage?.message) {
        return extractText(message.viewOnceMessage.message);
    }
    if (message.viewOnceMessageV2?.message) {
        return extractText(message.viewOnceMessageV2.message);
    }
    if (message.documentWithCaptionMessage?.message) {
        return extractText(message.documentWithCaptionMessage.message);
    }
    return message.conversation || 
           message.extendedTextMessage?.text || 
           message.imageMessage?.caption || 
           message.videoMessage?.caption || 
           null;
};

export const startWhatsAppBot = async () => {
    const { state, saveCreds } = await useDbAuthState();

    sock = makeWASocket({
        auth: state,
        printQRInTerminal: true,
        logger: pino({ level: 'silent' })
    });

    sock.ev.on('creds.update', saveCreds);

    sock.ev.on('connection.update', (update) => {
        const { connection, lastDisconnect, qr } = update;
        
        if (qr) {
            console.log('Scan this QR code with WhatsApp:');
            qrcode.generate(qr, { small: true });
        }

        if (connection === 'close') {
            const shouldReconnect = lastDisconnect.error?.output?.statusCode !== DisconnectReason.loggedOut;
            console.log('Connection closed due to', lastDisconnect.error, ', reconnecting:', shouldReconnect);
            if (shouldReconnect) startWhatsAppBot();
        } else if (connection === 'open') {
            console.log('WhatsApp connection opened successfully!');
        }
    });

    sock.ev.on('messages.upsert', async (m) => {
        const msg = m.messages[0];
        const textMessage = extractText(msg.message);

        console.log(`[Debug] Raw upsert: text="${textMessage}", fromMe=${msg.key.fromMe}, remoteJid="${msg.key.remoteJid}"`);
        console.log(`[Debug] Full msg.message structure:`, JSON.stringify(msg.message, null, 2));

        if (!textMessage || msg.key.remoteJid === 'status@broadcast') return;

        // 1. Ignore bot's own outbound replies to prevent infinite loops
        if (msg.key.id && sentMessageIds.has(msg.key.id)) return;

        const sender = msg.key.remoteJid;
        const isGroup = sender.endsWith('@g.us');
        const botName = process.env.BOT_NAME || 'Antigravity';
        
        const isOwnMessage = msg.key.fromMe;
        const senderUser = sender ? sender.split('@')[0].split(':')[0] : '';
        const ownUser = sock.user?.id ? sock.user.id.split('@')[0].split(':')[0] : '';
        const ownLid = sock.user?.lid ? sock.user.lid.split('@')[0].split(':')[0] : '';
        const isMessageYourself = senderUser && (
            (ownUser && senderUser === ownUser) || 
            (ownLid && senderUser === ownLid)
        );

        const hasBotPrefix = textMessage.toLowerCase().startsWith('.bot');
        const hasWakeWord = textMessage.toLowerCase().includes(botName.toLowerCase());

        console.log(`[Debug] Routing: isOwnMessage=${isOwnMessage}, senderUser="${senderUser}", ownUser="${ownUser}", ownLid="${ownLid}", isMessageYourself=${isMessageYourself}, hasBotPrefix=${hasBotPrefix}, hasWakeWord=${hasWakeWord}`);

        // 2. Message Routing Logic
        if (isOwnMessage) {
            // If it's an outbound message:
            // Only trigger if we are texting ourselves (Message Yourself) OR in a group chat,
            // AND the message starts with '.bot' OR contains the wake word (either/or)
            if (!isGroup && !isMessageYourself) {
                return; // Ignore outbound messages to friends
            }
            if (!hasBotPrefix && !hasWakeWord) {
                return; // Must have either .bot prefix or wake word
            }
        } else {
            // If it's an inbound message from someone else:
            if (isGroup) {
                const allowedGroups = process.env.ALLOWED_GROUPS ? process.env.ALLOWED_GROUPS.split(',') : [];
                if (!allowedGroups.includes(sender)) {
                    return; // Ignore unauthorized groups
                }
            }
            // Must have wake word in groups/DMs from others
            if (!hasWakeWord) {
                return;
            }
        }

        console.log(`[WhatsApp] Received from ${sender}: ${textMessage}`);

        try {
            await logMessage(sender, 'user', textMessage);
            const context = await getRecentContext(sender, 10);

            // FAST LAYER
            const replyText = await fastReply(context, textMessage);
            const sentMsg = await sock.sendMessage(sender, { text: replyText });
            
            // Register outbound reply to prevent infinite loops
            if (sentMsg && sentMsg.key && sentMsg.key.id) {
                sentMessageIds.add(sentMsg.key.id);
                setTimeout(() => sentMessageIds.delete(sentMsg.key.id), 60000);
            }
            
            await logMessage(sender, 'agent', replyText);

            // DEEP THINKING LAYER (Asynchronous Planner)
            // Passes full context to planner for long-term semantic memory and tasks
            const fullContext = await getRecentContext(sender, 20);
            runPlanner(sender, fullContext).catch(err => console.error("Planner error:", err));

        } catch (error) {
            console.error('[WhatsApp] Error processing message:', error);
        }
    });
};

export const sendMessageToParticipant = async (participant, text) => {
    if (sock) {
        const sentMsg = await sock.sendMessage(participant, { text });
        if (sentMsg && sentMsg.key && sentMsg.key.id) {
            sentMessageIds.add(sentMsg.key.id);
            setTimeout(() => sentMessageIds.delete(sentMsg.key.id), 60000);
        }
    }
};
