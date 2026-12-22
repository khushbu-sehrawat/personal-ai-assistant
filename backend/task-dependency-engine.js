
"use strict";

/*
 * JARVIS TASK DEPENDENCY INTELLIGENCE
 * Feature 4 of 7
 *
 * Reads dependencies from task-metadata-store.js.
 * Detects blocked tasks, missing dependencies and cycles.
 * Generates a recommended execution order.
 */

const {
    getAllTaskMetadata
} = require("./task-metadata-store");

function getTasks() {
    return getAllTaskMetadata();
}

function normalizeId(value) {
    return String(value || "").trim();
}

function isCompleted(task) {
    return (
        Number(task.progress) >= 100 ||
        task.status === "completed" ||
        task.state === "completed" ||
        task.completed === true
    );
}

function buildTaskMap(tasks) {
    const map = new Map();

    for (const task of tasks) {
        const id = normalizeId(task.taskId);

        if (id) {
            map.set(id, task);
        }
    }

    return map;
}

function getDependencies(task) {
    if (!Array.isArray(task.dependencies)) {
        return [];
    }

    return [
        ...new Set(
            task.dependencies
                .map(normalizeId)
                .filter(Boolean)
        )
    ];
}

/*
 * Find dependencies that are unfinished.
 */
function getTaskBlockers(task, taskMap) {
    const dependencies = getDependencies(task);

    return dependencies
        .filter(id => {
            const dependency = taskMap.get(id);

            return dependency && !isCompleted(dependency);
        })
        .map(id => {
            const dependency = taskMap.get(id);

            return {
                taskId: id,
                title: dependency.title || id,
                progress: Number(dependency.progress) || 0
            };
        });
}

/*
 * Detect references to dependencies that do not exist.
 */
function getMissingDependencies(task, taskMap) {
    return getDependencies(task).filter(
        id => !taskMap.has(id)
    );
}

/*
 * Analyze every task.
 */
function analyzeDependencies() {
    const tasks = getTasks();
    const taskMap = buildTaskMap(tasks);

    const results = tasks.map(task => {
        const blockers = getTaskBlockers(task, taskMap);
        const missing = getMissingDependencies(
            task,
            taskMap
        );

        return {
            taskId: task.taskId,
            title: task.title || task.taskId,
            completed: isCompleted(task),
            progress: Number(task.progress) || 0,
            dependencies: getDependencies(task),
            blockers,
            missingDependencies: missing,
            blocked: blockers.length > 0 || missing.length > 0,
            ready:
                !isCompleted(task) &&
                blockers.length === 0 &&
                missing.length === 0
        };
    });

    return {
        totalTasks: tasks.length,
        blockedTasks: results.filter(
            task => task.blocked
        ),
        readyTasks: results.filter(
            task => task.ready
        ),
        completedTasks: results.filter(
            task => task.completed
        ),
        tasks: results
    };
}

/*
 * Find dependency cycles using depth-first search.
 */
function detectDependencyCycles() {
    const tasks = getTasks();
    const taskMap = buildTaskMap(tasks);

    const visited = new Set();
    const visiting = new Set();
    const cycles = [];
    const path = [];

    function visit(taskId) {
        if (visiting.has(taskId)) {
            const start = path.indexOf(taskId);

            cycles.push([
                ...path.slice(start),
                taskId
            ]);

            return;
        }

        if (visited.has(taskId)) {
            return;
        }

        visiting.add(taskId);
        path.push(taskId);

        const task = taskMap.get(taskId);

        if (task) {
            for (const dependencyId of getDependencies(task)) {
                if (taskMap.has(dependencyId)) {
                    visit(dependencyId);
                }
            }
        }

        path.pop();
        visiting.delete(taskId);
        visited.add(taskId);
    }

    for (const task of tasks) {
        visit(normalizeId(task.taskId));
    }

    return {
        hasCycles: cycles.length > 0,
        cycles
    };
}

/*
 * Recommend a safe execution order.
 * Tasks with unfinished dependencies appear later.
 */
function getRecommendedTaskOrder() {
    const tasks = getTasks();
    const taskMap = buildTaskMap(tasks);

    const indegree = new Map();
    const dependents = new Map();

    for (const task of tasks) {
        const id = normalizeId(task.taskId);

        if (!id) continue;

        indegree.set(id, 0);
        dependents.set(id, []);
    }

    for (const task of tasks) {
        const id = normalizeId(task.taskId);

        for (const dependencyId of getDependencies(task)) {
            if (!taskMap.has(dependencyId)) continue;

            indegree.set(
                id,
                (indegree.get(id) || 0) + 1
            );

            dependents.get(dependencyId).push(id);
        }
    }

    const queue = [];

    for (const [id, count] of indegree) {
        if (count === 0) {
            queue.push(id);
        }
    }

    const ordered = [];

    while (queue.length > 0) {
        const id = queue.shift();
        const task = taskMap.get(id);

        if (task && !isCompleted(task)) {
            ordered.push({
                taskId: id,
                title: task.title || id,
                priority: task.priority || "medium",
                progress: Number(task.progress) || 0
            });
        }

        for (const dependentId of dependents.get(id) || []) {
            const nextCount =
                indegree.get(dependentId) - 1;

            indegree.set(dependentId, nextCount);

            if (nextCount === 0) {
                queue.push(dependentId);
            }
        }
    }

    const cycles = detectDependencyCycles();

    return {
        success: !cycles.hasCycles,
        order: cycles.hasCycles ? [] : ordered,
        count: cycles.hasCycles ? 0 : ordered.length,
        cycles: cycles.cycles,
        message: cycles.hasCycles
            ? "A dependency cycle was detected. Fix it before following the recommended order."
            : "Recommended task order generated."
    };
}

/*
 * Explain why a particular task is blocked.
 */
function explainTaskBlockage(taskId) {
    const id = normalizeId(taskId);

    if (!id) {
        throw new Error("A task ID is required.");
    }

    const tasks = getTasks();
    const taskMap = buildTaskMap(tasks);
    const task = taskMap.get(id);

    if (!task) {
        return {
            success: false,
            message: "Task not found."
        };
    }

    const blockers = getTaskBlockers(task, taskMap);
    const missing = getMissingDependencies(task, taskMap);

    return {
        success: true,
        taskId: id,
        title: task.title || id,
        blocked: blockers.length > 0 || missing.length > 0,
        blockers,
        missingDependencies: missing,
        message: blockers.length || missing.length
            ? `This task has ${blockers.length} unfinished dependencies and ${missing.length} missing dependencies.`
            : "This task is ready to start."
    };
}

/*
 * Find all tasks that directly depend on a given task.
 */
function getDependentTasks(taskId) {
    const id = normalizeId(taskId);

    if (!id) {
        throw new Error("A task ID is required.");
    }

    const tasks = getTasks();

    return tasks
        .filter(task => getDependencies(task).includes(id))
        .map(task => ({
            taskId: task.taskId,
            title: task.title || task.taskId,
            completed: isCompleted(task)
        }));
}

/*
 * Return a compact overview for JARVIS.
 */
function getDependencySummary() {
    const analysis = analyzeDependencies();
    const cycleReport = detectDependencyCycles();

    return {
        totalTasks: analysis.totalTasks,
        blocked: analysis.blockedTasks.length,
        ready: analysis.readyTasks.length,
        completed: analysis.completedTasks.length,
        hasDependencyCycles: cycleReport.hasCycles,
        cycles: cycleReport.cycles
    };
}

module.exports = {
    analyzeDependencies,
    detectDependencyCycles,
    getRecommendedTaskOrder,
    explainTaskBlockage,
    getDependentTasks,
    getDependencySummary
};
