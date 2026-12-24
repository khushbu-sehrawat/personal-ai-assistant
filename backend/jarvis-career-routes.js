
"use strict";

const express = require("express");
const router = express.Router();
const career = require("./jarvis-career");

router.use(express.json({ limit: "1mb" }));

function run(callback) {
  return async (req, res) => {
    try {
      const result = await callback(req);
      if (!res.headersSent) {
        res.json({ success: true, ...(
          result && typeof result === "object" && !Array.isArray(result)
            ? result
            : { data: result }
        )});
      }
    } catch (error) {
      if (!res.headersSent) {
        const status = /not found/i.test(error.message) ? 404 : 400;
        res.status(status).json({
          success: false,
          error: error.message || "Request failed"
        });
      }
    }
  };
}

function required(body, fields) {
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
// DASHBOARD AND ANALYTICS
// --------------------------------------------------

router.get("/overview", run(() => ({
  overview: career.getCareerOverview()
})));

router.get("/analytics", run(() => ({
  analytics: career.getAnalytics()
})));

router.get("/activity", run(req => ({
  activity: career.getCareerActivity(req.query.limit)
})));

// --------------------------------------------------
// OPPORTUNITIES
// --------------------------------------------------

router.post("/opportunities", run(req => {
  required(req.body, ["company", "role"]);

  return {
    opportunity: career.createOpportunity(req.body)
  };
}));

router.get("/opportunities", run(req => ({
  opportunities: career.listOpportunities({
    status: req.query.status,
    type: req.query.type,
    search: req.query.search
  })
})));

router.get("/opportunities/:id", run(req => {
  const opportunity = career.getOpportunity(req.params.id);
  if (!opportunity) throw new Error("Opportunity not found.");

  return { opportunity };
}));

router.patch("/opportunities/:id", run(req => ({
  opportunity: career.updateOpportunity(req.params.id, req.body)
})));

router.delete("/opportunities/:id", run(req => ({
  deleted: career.deleteOpportunity(req.params.id)
})));

// --------------------------------------------------
// APPLICATIONS
// --------------------------------------------------

router.post("/applications", run(req => {
  required(req.body, ["opportunityId"]);

  return {
    application: career.createApplication(req.body)
  };
}));

router.get("/applications", run(req => ({
  applications: career.listApplications(req.query.status || "all")
})));

router.get("/applications/:id", run(req => {
  const application = career.getApplication(req.params.id);
  if (!application) throw new Error("Application not found.");

  return { application };
}));

router.patch("/applications/:id", run(req => ({
  application: career.updateApplication(req.params.id, req.body)
})));

// --------------------------------------------------
// FOLLOW-UPS
// --------------------------------------------------

router.post("/followups", run(req => {
  required(req.body, ["applicationId", "title", "dueDate"]);

  return {
    followup: career.createFollowup(req.body)
  };
}));

router.get("/followups", run(req => ({
  followups: career.listFollowups(req.query.status || "all")
})));

router.post("/followups/:id/complete", run(req => ({
  followup: career.completeFollowup(req.params.id)
})));

// --------------------------------------------------
// INTERVIEWS
// --------------------------------------------------

router.post("/interviews", run(req => {
  required(req.body, ["applicationId", "interviewDate"]);

  return {
    interview: career.createInterview(req.body)
  };
}));

router.get("/interviews", run(() => ({
  interviews: career.listInterviews()
})));

// --------------------------------------------------
// SKILL TRACKING
// --------------------------------------------------

router.post("/skills", run(req => {
  required(req.body, ["name"]);

  return {
    skill: career.saveSkill(req.body)
  };
}));

router.get("/skills", run(() => ({
  skills: career.getSkills()
})));

module.exports = router;
