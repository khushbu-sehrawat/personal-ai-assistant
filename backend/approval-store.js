
const fs = require("node:fs");
const path = require("node:path");

const DATA_DIR = path.join(__dirname, "data");
const DATA_FILE = path.join(DATA_DIR, "approvals.json");

function ensureStorage() {
    if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
    }

    if (!fs.existsSync(DATA_FILE)) {
        writeData({
            pending: [],
            history: []
        });
    }
}

function readData() {
    ensureStorage();

    try {
        const raw = fs.readFileSync(DATA_FILE, "utf8");
        const data = JSON.parse(raw);

        return {
            pending: Array.isArray(data.pending) ? data.pending : [],
            history: Array.isArray(data.history) ? data.history : []
        };
    } catch (error) {
        throw new Error(`Could not read approval storage: ${error.message}`);
    }
}

function writeData(data) {
    fs.mkdirSync(DATA_DIR, { recursive: true });

    const temporaryFile = `${DATA_FILE}.tmp`;

    fs.writeFileSync(
        temporaryFile,
        JSON.stringify(data, null, 2),
        "utf8"
    );

    fs.renameSync(temporaryFile, DATA_FILE);
}

function savePending(approval) {
    const data = readData();
    const index = data.pending.findIndex(item => item.id === approval.id);

    if (index >= 0) {
        data.pending[index] = approval;
    } else {
        data.pending.push(approval);
    }

    writeData(data);
    return approval;
}

function removePending(id) {
    const data = readData();
    const originalLength = data.pending.length;

    data.pending = data.pending.filter(item => item.id !== id);

    if (data.pending.length !== originalLength) {
        writeData(data);
        return true;
    }

    return false;
}

function getPending() {
    return readData().pending;
}

function addHistory(entry) {
    const data = readData();

    data.history.unshift(entry);
    data.history = data.history.slice(0, 500);

    writeData(data);
    return entry;
}

function getHistory(limit = 50) {
    const safeLimit = Math.max(1, Math.min(Number(limit) || 50, 200));
    return readData().history.slice(0, safeLimit);
}

module.exports = {
    savePending,
    removePending,
    getPending,
    addHistory,
    getHistory
};
