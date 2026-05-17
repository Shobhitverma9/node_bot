import { proto, initAuthCreds, BufferJSON } from '@whiskeysockets/baileys';
import { db } from './postgres.js';

/**
 * Custom database authentication adapter for Baileys.
 * Intercepts read/write operations and stores credentials directly in PostgreSQL.
 */
export const useDbAuthState = async () => {
    const writeData = async (data, id) => {
        const value = JSON.stringify(data, BufferJSON.replacer);
        await db.query(
            'INSERT INTO auth_state (id, value) VALUES ($1, $2) ON CONFLICT (id) DO UPDATE SET value = $2',
            [id, value]
        );
    };

    const readData = async (id) => {
        try {
            const res = await db.query('SELECT value FROM auth_state WHERE id = $1', [id]);
            if (res.rows.length === 0) return null;
            return JSON.parse(res.rows[0].value, BufferJSON.reviver);
        } catch (error) {
            return null;
        }
    };

    const removeData = async (id) => {
        try {
            await db.query('DELETE FROM auth_state WHERE id = $1', [id]);
        } catch (error) {}
    };

    const creds = await readData('creds') || initAuthCreds();

    return {
        state: {
            creds,
            keys: {
                get: async (type, ids) => {
                    const data = {};
                    await Promise.all(
                        ids.map(async (id) => {
                            let value = await readData(`${type}-${id}`);
                            if (type === 'app-state-sync-key' && value) {
                                value = proto.Message.AppStateSyncKeyData.fromObject(value);
                            }
                            data[id] = value;
                        })
                    );
                    return data;
                },
                set: async (data) => {
                    const tasks = [];
                    for (const category in data) {
                        for (const id in data[category]) {
                            const value = data[category][id];
                            const sId = `${category}-${id}`;
                            if (value) {
                                tasks.push(writeData(value, sId));
                            } else {
                                tasks.push(removeData(sId));
                            }
                        }
                    }
                    await Promise.all(tasks);
                }
            }
        },
        saveCreds: () => writeData(creds, 'creds')
    };
};
