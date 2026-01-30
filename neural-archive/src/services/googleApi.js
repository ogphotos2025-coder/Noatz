
const SCOPES = 'https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/calendar.events https://www.googleapis.com/auth/drive.file';
const DISCOVERY_DOCS = [
    'https://sheets.googleapis.com/$discovery/rest?version=v4',
    'https://www.googleapis.com/discovery/v1/apis/calendar/v3/rest',
    'https://www.googleapis.com/discovery/v1/apis/drive/v3/rest'
];

let tokenClient;
let gapiInited = false;
let gisInited = false;

// We need to wait for the scripts to load
export const initGoogleClient = (clientId, onInitComplete) => {
    if (!clientId) {
        console.error("Google Client ID is missing");
        return;
    }

    const checkScripts = setInterval(() => {
        if (typeof window.gapi !== 'undefined' && typeof window.google !== 'undefined') {
            clearInterval(checkScripts);
            initializeGapiClient(clientId, onInitComplete);
        }
    }, 100);
};

const initializeGapiClient = async (clientId, onInitComplete) => {
    await new Promise((resolve) => {
        window.gapi.load('client', resolve);
    });

    try {
        await window.gapi.client.init({
            discoveryDocs: DISCOVERY_DOCS,
        });
        gapiInited = true;

        tokenClient = window.google.accounts.oauth2.initTokenClient({
            client_id: clientId,
            scope: SCOPES,
            callback: '', // defined at request time
        });
        gisInited = true;

        if (onInitComplete) onInitComplete(true);
    } catch (err) {
        console.error("Error initializing GAPI", err);
        if (onInitComplete) onInitComplete(false);
    }
};

export const signIn = () => {
    return new Promise((resolve, reject) => {
        if (!tokenClient) return reject("Token Client not initialized");

        tokenClient.callback = async (resp) => {
            if (resp.error !== undefined) {
                reject(resp);
            }
            resolve(resp);
        };

        if (window.gapi.client.getToken() === null) {
            tokenClient.requestAccessToken({ prompt: 'consent' });
        } else {
            tokenClient.requestAccessToken({ prompt: '' });
        }
    });
};

export const signOut = () => {
    const token = window.gapi.client.getToken();
    if (token !== null) {
        window.google.accounts.oauth2.revoke(token.access_token);
        window.gapi.client.setToken('');
    }
};

export const getUserProfile = async () => {
    // Basic profile info is not directly available via GAPI with just sheets/calendar scope
    // We would need 'profile' scope and OIDC, but for now we might just assume logic works.
    // Or we can use people api if needed. skipping for MVP simplicity.
    return { name: "User" };
};

/**
 * Main coordinator for syncing data
 */
export const syncData = async (data) => {
    if (!gapiInited) throw new Error("Google API not initialized. Refresh page.");

    // Check for token
    const token = window.gapi.client.getToken();
    if (!token) throw new Error("Not signed in. Please click 'Sign In'.");

    try {
        const sheetName = "Neural Archive";
        const spreadsheetId = await ensureSpreadsheet(sheetName);

        // Validate spreadsheetId
        if (!spreadsheetId) throw new Error("Failed to find or create spreadsheet (ID is null)");

        await appendRow(spreadsheetId, data);

        if (data.category === 'Event' && data.action_date) {
            await createCalendarEvent(data);
        }

        return spreadsheetId;
    } catch (err) {
        console.error("Deep Sync Error:", err);
        // Robust error extraction
        let msg = "Unknown Error";
        if (typeof err === 'string') msg = err;
        else if (err.result?.error?.message) msg = err.result.error.message;
        else if (err.message) msg = err.message;
        else msg = JSON.stringify(err); // Last resort: dump the object

        throw new Error(msg);
    }
};

const ensureSpreadsheet = async (title) => {
    // 1. Search for existing sheet
    const listResp = await window.gapi.client.drive.files.list({
        q: `name = '${title}' and mimeType = 'application/vnd.google-apps.spreadsheet' and trashed = false`,
        fields: 'files(id, name)',
    });

    if (listResp.result.files && listResp.result.files.length > 0) {
        return listResp.result.files[0].id;
    }

    // 2. Create if not found
    const createResp = await window.gapi.client.sheets.spreadsheets.create({
        resource: {
            properties: { title: title },
            sheets: [{
                properties: {
                    title: "Archive"
                }
            }]
        }
    });

    const spreadsheetId = createResp.result.spreadsheetId;

    // 3. Add headers
    const headers = ["Timestamp", "Category", "Summary", "Action Date", "Action Time", "Priority", "Status", "Verbatim"];
    await window.gapi.client.sheets.spreadsheets.values.update({
        spreadsheetId,
        range: "Archive!A1:H1",
        valueInputOption: "USER_ENTERED",
        resource: { values: [headers] }
    });

    return spreadsheetId;
};

const appendRow = async (spreadsheetId, item) => {
    const row = [
        item.timestamp,
        item.category,
        item.summary,
        item.action_date || '',
        item.action_time || '',
        item.priority || 'Medium',
        'Active',
        item.verbatim
    ];

    await window.gapi.client.sheets.spreadsheets.values.append({
        spreadsheetId,
        range: "Archive!A:H",
        valueInputOption: "USER_ENTERED",
        resource: { values: [row] }
    });
};

const createCalendarEvent = async (item) => {
    // Detect User Timezone (e.g. "America/New_York")
    const userTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

    // Construct Local DateTime Strings (No 'Z', no UTC conversion)
    // We want to send "2026-01-25T14:00:00" exactly as is.
    let eventResource = {
        summary: item.summary,
        description: `Category: ${item.category}\n\n${item.verbatim}`,
        start: {},
        end: {}
    };

    if (item.action_time) {
        // Timed Event
        const startStr = `${item.action_date}T${item.action_time}:00`;
        // Calculate end time manually (1 hour later) WITHOUT converting to UTC objects
        // We'll just manipulate the string or use basic math if crossing midnight, 
        // but for safety let's just create a Date, add hour, and format back to local string.

        // Helper to get local ISO-like string
        const getLocalISO = (d) => {
            const pad = n => n.toString().padStart(2, '0');
            return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
        };

        const startDateObj = new Date(startStr);
        const endDateObj = new Date(startDateObj.getTime() + 60 * 60 * 1000);

        eventResource.start = {
            dateTime: startStr, // Send literal local time
            timeZone: userTimeZone
        };
        eventResource.end = {
            dateTime: getLocalISO(endDateObj),
            timeZone: userTimeZone
        };

    } else {
        // All Day Event
        eventResource.start = {
            date: item.action_date
        };
        eventResource.end = {
            date: item.action_date // Google requires end date for all-day (exclusive), but often accepts same day
        };
    }

    try {
        await window.gapi.client.calendar.events.insert({
            calendarId: 'primary',
            resource: eventResource
        });
    } catch (e) {
        console.error("Calendar sync failed", e);
        // Don't block whole flow if calendar fails
    }
};
