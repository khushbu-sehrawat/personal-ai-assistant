
"use strict";

const express = require("express");
const router = express.Router();
const autonomy = require("./jarvis-autonomy");

router.use(express.json({ limit: "1mb" }));

function sendError(res, error) {
  const message = error?.message || "Internal error";
  const status = /not found/i.test(message) ? 404 : 400;
  return res.status(status).json({
    success: false,
    error: message
  });
}

function handle(callback) {
  return async (req, res) => {
    try {
      const result = await callback(req, res);
      if (result !== undefined && !res.headersSent) {
        res.json({ success: true, ...(
          result && typeof result === "object" && !Array.isArray(result)
            ? result
            : { data: result }
        ) });
      }
    } catch (error) {
      if (!res.headersSent) sendError(res, error);
    }
  };
}

function requireFields(body, fields) {
  for (const field of fields) {
    if (
      body[field] === undefined ||
      body[field] === null ||
      String(body[field]).trim() === ""
    ) {
      throw new Error(`${field} is required.`);
    }
  }
}

// --------------------------------------------------
// SYSTEM STATUS
// --------------------------------------------------

router.get("/status", handle(() => ({
  engine: "JARVIS Autonomy Engine",
  version: "1.0.0",
  status: "operational",
  recovery: autonomy.recovery,
  overview: autonomy.getOverview()
})));

router.get("/overview", handle(() => ({
  overview: autonomy.getOverview()
})));

router.get("/context", handle(() => autonomy.getContext()));

// --------------------------------------------------
// INTENT DETECTION
// --------------------------------------------------

router.post("/intent", handle((req) => {
  requireFields(req.body, ["message"]);
  return { intent: autonomy.detectIntent(req.body.message) };
}));

// --------------------------------------------------
// WORKFLOWS
// --------------------------------------------------

router.post("/workflows", handle((req) => {
  requireFields(req.body, ["title", "goal"]);

  if (req.body.steps !== undefined && !Array.isArray(req.body.steps)) {
    throw new Error("steps must be an array.");
  }

  return { workflow: autonomy.createWorkflow(req.body) };
}));

router.get("/workflows", handle((req) => ({
  workflows: autonomy.listWorkflows(req.query.status || "all")
})));

router.get("/workflows/:id", handle((req) => {
  const workflow = autonomy.getWorkflow(req.params.id);
  if (!workflow) throw new Error("Workflow not found.");
  return { workflow };
}));

// --------------------------------------------------
// WORKFLOW STEP CONTROL
// --------------------------------------------------

router.patch("/steps/:id/status", handle((req) => {
  requireFields(req.body, ["status"]);
  return {
    workflow: autonomy.updateStep(
      req.params.id,
      req.body.status,
      {
        result: req.body.result,
        error: req.body.error
      }
    )
  };
}));

router.post("/steps/:id/approve", handle((req) => ({
  workflow: autonomy.approveStep(req.params.id)
})));

router.post("/steps/:id/reject", handle((req) => ({
  workflow: autonomy.rejectStep(
    req.params.id,
    req.body.reason || "Rejected by user"
  )
})));

// --------------------------------------------------
// ACTION REGISTRY
// --------------------------------------------------

router.get("/actions", handle(() => ({
  actions: autonomy.listActions()
})));

// Registering handlers is intentionally a server-side operation.
// No API endpoint can upload arbitrary executable code.

router.post("/actions/execute", handle(async (req, res) => {
  requireFields(req.body, ["name"]);

  const result = await autonomy.executeAction(
    req.body.name,
    req.body.payload || {},
    req.body.approved === true
  );

  if (result.requiresApproval) {
    res.status(202).json({
      success: false,
      requiresApproval: true,
      message: result.message
    });
    return;
  }

  return result;
}));

// --------------------------------------------------
// LINKED MEMORY
// --------------------------------------------------

router.post("/memory/links", handle((req) => {
  requireFields(req.body, ["subject", "relation", "object"]);

  return {
    id: autonomy.rememberLink(req.body)
  };
}));

router.get("/memory/links", handle((req) => {
  requireFields(req.query, ["q"]);

  return {
    links: autonomy.findRelatedMemory(req.query.q)
  };
}));

// --------------------------------------------------
// PREDICTIVE INTELLIGENCE
// --------------------------------------------------

router.get("/predictions", handle(() => ({
  predictions: autonomy.getPredictions()
})));

// --------------------------------------------------
// SELF-EVALUATION
// --------------------------------------------------

router.post("/evaluations", handle((req) => {
  requireFields(req.body, ["expected", "actual"]);

  return {
    id: autonomy.recordEvaluation(req.body)
  };
}));

router.get("/evaluations/lessons", handle((req) => ({
  lessons: autonomy.getLessons(req.query.limit)
})));

// --------------------------------------------------
// AUDIT AND RECOVERY
// --------------------------------------------------

router.get("/audit", handle((req) => ({
  history: autonomy.getAuditHistory(req.query.limit)
})));

router.post("/recovery", handle(() => ({
  recovery: autonomy.recoverInterruptedWork()
})));

module.exports = router;
