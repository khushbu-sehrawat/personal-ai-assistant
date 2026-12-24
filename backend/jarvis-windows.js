
"use strict";

const os = require("node:os");
const fs = require("node:fs/promises");
const path = require("node:path");
const { spawn } = require("node:child_process");
const { DatabaseSync } = require("node:sqlite");
const crypto = require("node:crypto");

const DB_PATH = path.join(__dirname, "jarvis-windows.db");

// Keep file operations inside this workspace.
const WORKSPACE_ROOT = path.resolve(
  process.env.JARVIS_WORKSPACE || path.join(__dirname, "..", "workspace")
);

const db = new DatabaseSync(DB_PATH);

db.exec(`
  CREATE TABLE IF NOT EXISTS windows_approvals (
    id TEXT PRIMARY KEY,
    action TEXT NOT NULL,
    payload TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    resolved_at TEXT
  );

  CREATE TABLE IF NOT EXISTS windows_audit (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action TEXT NOT NULL,
    details TEXT,
    status TEXT NOT NULL,
    result TEXT,
    created_at TEXT NOT NULL
  );
`);

const APP_ALLOWLIST = {
  notepad: {
    command: "notepad.exe",
    args: []
  },
  calculator: {
    command: "calc.exe",
    args: []
  },
  explorer: {
    command: "explorer.exe",
    args: []
  },
  paint: {
    command: "mspaint.exe",
    args: []
  },
  taskmanager: {
    command: "taskmgr.exe",
    args: []
  },
  powershell: {
    command: "powershell.exe",
    args: ["-NoProfile"]
  }
};

function now() {
  return new Date().toISOString();
}

function audit(action, details, status, result = null) {
  db.prepare(`
    INSERT INTO windows_audit
    (action, details, status, result, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(
    action,
    JSON.stringify(details || {}),
    status,
    result ? JSON.stringify(result) : null,
    now()
  );
}

function safePath(input) {
  if (typeof input !== "string" || !input.trim()) {
    throw new Error("A valid workspace path is required.");
  }

  const resolved = path.resolve(WORKSPACE_ROOT, input);
  const relative = path.relative(WORKSPACE_ROOT, resolved);

  if (
    relative === ".." ||
    relative.startsWith(`..${path.sep}`) ||
    path.isAbsolute(relative)
  ) {
    throw new Error("Access outside the JARVIS workspace is blocked.");
  }

  return resolved;
}

function requireWindows() {
  if (process.platform !== "win32") {
    throw new Error("This action is supported only on Windows.");
  }
}

function getSystemInfo() {
  const cpus = os.cpus();

  return {
    platform: process.platform,
    operatingSystem: os.type(),
    release: os.release(),
    architecture: os.arch(),
    hostname: os.hostname(),
    username: os.userInfo().username,
    uptimeSeconds: os.uptime(),
    cpu: {
      model: cpus[0]?.model || "Unknown",
      cores: cpus.length,
      speedMHz: cpus[0]?.speed || 0
    },
    memory: {
      totalBytes: os.totalmem(),
      freeBytes: os.freemem(),
      usedBytes: os.totalmem() - os.freemem(),
      usagePercent: Number(
        ((1 - os.freemem() / os.totalmem()) * 100).toFixed(2)
      )
    },
    nodeVersion: process.version,
    workspace: WORKSPACE_ROOT,
    timestamp: now()
  };
}

function getWorkspaceInfo() {
  return {
    root: WORKSPACE_ROOT,
    exists: true,
    allowedOperations: [
      "list",
      "read_text",
      "create_text",
      "rename"
    ]
  };
}

async function ensureWorkspace() {
  await fs.mkdir(WORKSPACE_ROOT, { recursive: true });
  return WORKSPACE_ROOT;
}

function launchApp(appName) {
  requireWindows();

  const key = String(appName || "").toLowerCase().trim();
  const app = APP_ALLOWLIST[key];

  if (!app) {
    throw new Error(
      `App not allowed. Available apps: ${Object.keys(APP_ALLOWLIST).join(", ")}`
    );
  }

  const child = spawn(app.command, app.args, {
    detached: true,
    stdio: "ignore",
    windowsHide: false,
    shell: false
  });

  child.unref();

  audit("launch_app", { app: key }, "started");

  return {
    success: true,
    app: key,
    message: `${key} launch requested.`
  };
}

function openUrl(url) {
  requireWindows();

  let parsed;

  try {
    parsed = new URL(String(url));
  } catch {
    throw new Error("Invalid URL.");
  }

  if (!["http:", "https:"].includes(parsed.protocol)) {
    throw new Error("Only HTTP and HTTPS URLs are allowed.");
  }

  const child = spawn(
    "rundll32.exe",
    ["url.dll,FileProtocolHandler", parsed.href],
    {
      detached: true,
      stdio: "ignore",
      shell: false,
      windowsHide: true
    }
  );

  child.unref();

  audit("open_url", { url: parsed.href }, "started");

  return {
    success: true,
    url: parsed.href
  };
}

async function listFiles(relativePath = ".") {
  await ensureWorkspace();

  const directory = safePath(relativePath);
  const entries = await fs.readdir(directory, {
    withFileTypes: true
  });

  const results = [];

  for (const entry of entries) {
    const fullPath = path.join(directory, entry.name);
    const stats = await fs.stat(fullPath);

    results.push({
      name: entry.name,
      type: entry.isDirectory() ? "directory" : "file",
      sizeBytes: stats.size,
      modifiedAt: stats.mtime.toISOString()
    });
  }

  audit("list_files", { path: relativePath }, "success");

  return results;
}

async function readTextFile(relativePath, maxBytes = 200000) {
  const filePath = safePath(relativePath);
  const stats = await fs.stat(filePath);

  if (!stats.isFile()) {
    throw new Error("The requested path is not a file.");
  }

  if (stats.size > maxBytes) {
    throw new Error("File is too large to read through this action.");
  }

  const content = await fs.readFile(filePath, "utf8");

  audit("read_text_file", { path: relativePath }, "success");

  return {
    path: relativePath,
    content,
    sizeBytes: stats.size
  };
}

async function createTextFile(relativePath, content) {
  const filePath = safePath(relativePath);

  if (typeof content !== "string") {
    throw new Error("File content must be text.");
  }

  await ensureWorkspace();
  await fs.mkdir(path.dirname(filePath), { recursive: true });

  // Never silently overwrite an existing file.
  await fs.writeFile(filePath, content, {
    encoding: "utf8",
    flag: "wx"
  });

  audit(
    "create_text_file",
    { path: relativePath, size: content.length },
    "success"
  );

  return {
    success: true,
    path: relativePath,
    sizeBytes: Buffer.byteLength(content)
  };
}

async function renameFile(oldRelativePath, newRelativePath) {
  const oldPath = safePath(oldRelativePath);
  const newPath = safePath(newRelativePath);

  await fs.mkdir(path.dirname(newPath), { recursive: true });

  // Refuse to overwrite the destination.
  try {
    await fs.access(newPath);
    throw new Error("Destination already exists.");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }

  await fs.rename(oldPath, newPath);

  audit(
    "rename_file",
    { from: oldRelativePath, to: newRelativePath },
    "success"
  );

  return {
    success: true,
    from: oldRelativePath,
    to: newRelativePath
  };
}

function requestApproval(action, payload = {}) {
  const id = crypto.randomUUID();

  db.prepare(`
    INSERT INTO windows_approvals
    (id, action, payload, status, created_at)
    VALUES (?, ?, ?, 'pending', ?)
  `).run(id, action, JSON.stringify(payload), now());

  audit(action, payload, "awaiting_approval", { approvalId: id });

  return {
    approvalId: id,
    action,
    status: "pending",
    message: "Approval is required before this action can execute."
  };
}

function getApproval(id) {
  return db.prepare(`
    SELECT * FROM windows_approvals WHERE id = ?
  `).get(id);
}

async function approveAction(id) {
  const approval = getApproval(id);

  if (!approval) throw new Error("Approval request not found.");
  if (approval.status !== "pending") {
    throw new Error(`Approval is already ${approval.status}.`);
  }

  const payload = JSON.parse(approval.payload);
  let result;

  try {
    switch (approval.action) {
      case "launch_app":
        result = launchApp(payload.app);
        break;

      case "open_url":
        result = openUrl(payload.url);
        break;

      case "create_text_file":
        result = await createTextFile(payload.path, payload.content);
        break;

      case "rename_file":
        result = await renameFile(payload.from, payload.to);
        break;

      default:
        throw new Error("This action cannot be approved or executed.");
    }

    db.prepare(`
      UPDATE windows_approvals
      SET status = 'approved', resolved_at = ?
      WHERE id = ?
    `).run(now(), id);

    audit("approval_executed", { approvalId: id }, "success", result);

    return {
      success: true,
      approvalId: id,
      result
    };
  } catch (error) {
    db.prepare(`
      UPDATE windows_approvals
      SET status = 'failed', resolved_at = ?
      WHERE id = ?
    `).run(now(), id);

    audit(
      "approval_execution",
      { approvalId: id },
      "failed",
      { error: error.message }
    );

    throw error;
  }
}

function rejectAction(id) {
  const approval = getApproval(id);

  if (!approval) throw new Error("Approval request not found.");
  if (approval.status !== "pending") {
    throw new Error(`Approval is already ${approval.status}.`);
  }

  db.prepare(`
    UPDATE windows_approvals
    SET status = 'rejected', resolved_at = ?
    WHERE id = ?
  `).run(now(), id);

  audit("approval_rejected", { approvalId: id }, "rejected");

  return {
    success: true,
    approvalId: id,
    status: "rejected"
  };
}

function listApprovals(status = null) {
  if (status) {
    return db.prepare(`
      SELECT * FROM windows_approvals
      WHERE status = ?
      ORDER BY created_at DESC
    `).all(status);
  }

  return db.prepare(`
    SELECT * FROM windows_approvals
    ORDER BY created_at DESC
  `).all();
}

function getAuditHistory(limit = 100) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 100, 500));

  return db.prepare(`
    SELECT * FROM windows_audit
    ORDER BY id DESC
    LIMIT ?
  `).all(safeLimit);
}

function getOverview() {
  const pending = db.prepare(`
    SELECT COUNT(*) AS count
    FROM windows_approvals WHERE status = 'pending'
  `).get().count;

  const actions = db.prepare(`
    SELECT COUNT(*) AS count FROM windows_audit
  `).get().count;

  return {
    system: getSystemInfo(),
    workspace: getWorkspaceInfo(),
    pendingApprovals: pending,
    totalAuditedActions: actions,
    allowedApps: Object.keys(APP_ALLOWLIST)
  };
}

module.exports = {
  getSystemInfo,
  getWorkspaceInfo,
  ensureWorkspace,
  launchApp,
  openUrl,
  listFiles,
  readTextFile,
  createTextFile,
  renameFile,
  requestApproval,
  approveAction,
  rejectAction,
  listApprovals,
  getAuditHistory,
  getOverview
};
