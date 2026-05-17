import { google } from 'googleapis';
import dotenv from 'dotenv';

dotenv.config();

// Initialize the Google Sheets API client
let sheetsClient = null;

try {
    if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
        const auth = new google.auth.GoogleAuth({
            keyFile: process.env.GOOGLE_APPLICATION_CREDENTIALS,
            scopes: ['https://www.googleapis.com/auth/spreadsheets'],
        });
        sheetsClient = google.sheets({ version: 'v4', auth });
        console.log('Google Sheets integration initialized.');
    } else {
        console.warn('No GOOGLE_APPLICATION_CREDENTIALS found. Sheets integration is disabled.');
    }
} catch (error) {
    console.error('Failed to initialize Google Sheets:', error);
}

export const readSheet = async (range) => {
    if (!sheetsClient || !process.env.TARGET_SHEET_ID) {
        return { error: 'Sheets not configured' };
    }
    
    try {
        const response = await sheetsClient.spreadsheets.values.get({
            spreadsheetId: process.env.TARGET_SHEET_ID,
            range: range,
        });
        return response.data.values;
    } catch (error) {
        console.error('Error reading sheet:', error);
        return { error: error.message };
    }
};

export const appendRow = async (range, values) => {
    if (!sheetsClient || !process.env.TARGET_SHEET_ID) {
        return { error: 'Sheets not configured' };
    }
    
    try {
        const response = await sheetsClient.spreadsheets.values.append({
            spreadsheetId: process.env.TARGET_SHEET_ID,
            range: range,
            valueInputOption: 'USER_ENTERED',
            requestBody: {
                values: [values]
            }
        });
        return response.data;
    } catch (error) {
        console.error('Error appending to sheet:', error);
        return { error: error.message };
    }
};
