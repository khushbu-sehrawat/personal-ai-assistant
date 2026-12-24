
"use strict";

const express = require("express");
const router = express.Router();
const windows = require("./jarvis-windows");

router.get("/overview", (req, res) => {
  try {
    res.json({ success: true, data: windows.getOverview() });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/system", (req, res) => {
  try {
    res.json({ success: true, data: windows.getSystemInfo() });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/workspace", (req, res) => {
  try {
    res.json({ success: true, data: windows.getWorkspaceInfo() });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/files", async (req, res) => {
  try {
    const files = await windows.listFiles(req.query.path || ".");
    res.json({ success: true, data: files });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get("/files/read", async (req, res) => {
  try {
    if (!req.query.path) {
      return res.status(400).json({
        success: false,
        error: "File path is required."
      });
    }

    const data = await windows.readTextFile(req.query.path);
    res.json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

// Every state-changing desktop action starts as an approval request.
router.post("/actions/launch-app", (req, res) => {
  try {
    const { app } = req.body || {};

    if (!app) {
      return res.status(400).json({
        success: false,
        error: "App name is required."
      });
    }

    const data = windows.requestApproval("launch_app", { app });
    res.status(202).json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post("/actions/open-url", (req, res) => {
  try {
    const { url } = req.body || {};

    if (!url) {
      return res.status(400).json({
        success: false,
        error: "URL is required."
      });
    }

    const data = windows.requestApproval("open_url", { url });
    res.status(202).json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post("/files/create", (req, res) => {
  try {
    const { path, content } = req.body || {};

    if (!path || typeof content !== "string") {
      return res.status(400).json({
        success: false,
        error: "Path and text content are required."
      });
    }

    const data = windows.requestApproval("create_text_file", {
      path,
      content
    });

    res.status(202).json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post("/files/rename", (req, res) => {
  try {
    const { from, to } = req.body || {};

    if (!from || !to) {
      return res.status(400).json({
        success: false,
        error: "Source and destination paths are required."
      });
    }

    const data = windows.requestApproval("rename_file", { from, to });
    res.status(202).json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get("/approvals", (req, res) => {
  try {
    const data = windows.listApprovals(req.query.status || null);
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.post("/approvals/:id/approve", async (req, res) => {
  try {
    const data = await windows.approveAction(req.params.id);
    res.json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.post("/approvals/:id/reject", (req, res) => {
  try {
    const data = windows.rejectAction(req.params.id);
    res.json({ success: true, data });
  } catch (error) {
    res.status(400).json({ success: false, error: error.message });
  }
});

router.get("/audit", (req, res) => {
  try {
    const data = windows.getAuditHistory(req.query.limit);
    res.json({ success: true, data });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
});

router.get("/status", (req, res) => {
  res.json({
    success: true,
    module: "JARVIS Windows Control",
    status: "online",
    capabilities: [
      "system_information",
      "application_launching",
      "browser_opening",
      "workspace_file_listing",
      "workspace_file_reading",
      "workspace_file_creation",
      "workspace_file_renaming",
      "approval_management",
      "action_audit"
    ]
  });
});

module.exports = router;
