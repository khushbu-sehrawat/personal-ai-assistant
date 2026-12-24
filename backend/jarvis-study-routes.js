
"use strict";

const express = require("express");
const router = express.Router();
const study = require("./jarvis-study");

router.use(express.json({ limit: "1mb" }));

function endpoint(callback) {
  return async (req, res) => {
    try {
      const result = await callback(req);

      if (!res.headersSent) {
        res.json({
          success: true,
          ...(result && typeof result === "object" && !Array.isArray(result)
            ? result
            : { data: result })
        });
      }
    } catch (error) {
      if (!res.headersSent) {
        res.status(/not found/i.test(error.message) ? 404 : 400).json({
          success: false,
          error: error.message || "Study request failed"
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
// DASHBOARD
// --------------------------------------------------

router.get("/overview", endpoint(() => ({
  overview: study.getStudyOverview()
})));

router.get("/analytics", endpoint(() => ({
  analytics: study.getStudyAnalytics()
})));

router.get("/recommendations", endpoint(() => ({
  recommendations: study.getRevisionRecommendations()
})));

// --------------------------------------------------
// SUBJECTS
// --------------------------------------------------

router.post("/subjects", endpoint(req => {
  required(req.body, ["name"]);

  return {
    subject: study.createSubject(req.body)
  };
}));

router.get("/subjects", endpoint(() => ({
  subjects: study.listSubjects()
})));

router.patch("/subjects/:id", endpoint(req => ({
  subject: study.updateSubject(req.params.id, req.body)
})));

// --------------------------------------------------
// SYLLABUS
// --------------------------------------------------

router.post("/topics", endpoint(req => {
  required(req.body, ["subjectId", "title"]);

  return {
    topic: study.createTopic(req.body)
  };
}));

router.get("/subjects/:id/topics", endpoint(req => ({
  topics: study.listTopics(
    req.params.id,
    req.query.status || "all"
  )
})));

router.patch("/topics/:id", endpoint(req => ({
  topic: study.updateTopic(req.params.id, req.body)
})));

// --------------------------------------------------
// EXAMS
// --------------------------------------------------

router.post("/exams", endpoint(req => {
  required(req.body, ["subjectId", "title", "examDate"]);

  return {
    exam: study.createExam(req.body)
  };
}));

router.get("/exams", endpoint(() => ({
  exams: study.listExams()
})));

// --------------------------------------------------
// ASSIGNMENTS
// --------------------------------------------------

router.post("/assignments", endpoint(req => {
  required(req.body, ["subjectId", "title", "dueDate"]);

  return {
    assignment: study.createAssignment(req.body)
  };
}));

router.get("/assignments", endpoint(req => ({
  assignments: study.listAssignments(
    req.query.status || "all"
  )
})));

router.post("/assignments/:id/complete", endpoint(req => ({
  assignment: study.completeAssignment(req.params.id)
})));

// --------------------------------------------------
// REVISION
// --------------------------------------------------

router.post("/revision", endpoint(req => {
  required(req.body, ["topicId", "scheduledAt"]);

  return {
    revision: study.scheduleRevision(req.body)
  };
}));

router.get("/revision", endpoint(req => ({
  revisions: study.listRevisions(
    req.query.status || "all"
  )
})));

router.post("/revision/:id/complete", endpoint(req => ({
  revision: study.completeRevision(req.params.id, req.body)
})));

// --------------------------------------------------
// STUDY SESSIONS
// --------------------------------------------------

router.post("/sessions/start", endpoint(req => {
  required(req.body, ["subjectId"]);

  return {
    session: study.startStudySession(req.body)
  };
}));

router.post("/sessions/:id/finish", endpoint(req => ({
  session: study.finishStudySession(req.params.id, req.body)
})));

router.get("/sessions", endpoint(req => ({
  sessions: study.listStudySessions(req.query.limit)
})));

module.exports = router;
