const { describe, it, beforeEach, afterEach } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { EventEmitter } = require("node:events");
const { PassThrough } = require("node:stream");
const mongoose = require("mongoose");

const Expense = require("../src/model");
const { tools, executeTool } = require("../src/tools");

// Simple in-memory store mocking Expense Mongoose methods
function createMockStore() {
    let docs = [];

    const matchesFilter = (doc, filter = {}) => {
        if (filter.type && doc.type !== filter.type) return false;
        if (filter.category && doc.category !== filter.category) return false;
        if (filter.description?.$regex) {
            const re = new RegExp(filter.description.$regex, filter.description.$options || "");
            if (!re.test(doc.description)) return false;
        }
        return true;
    };

    const origCreate = Expense.create;
    const origFind = Expense.find;
    const origFindByIdAndUpdate = Expense.findByIdAndUpdate;
    const origFindByIdAndDelete = Expense.findByIdAndDelete;
    const origAggregate = Expense.aggregate;

    Expense.create = async (payload) => {
        const now = new Date();
        const doc = {
            _id: new mongoose.Types.ObjectId(),
            ...payload,
            createdAt: now,
            updatedAt: now
        };
        docs.push(doc);
        return doc;
    };

    Expense.find = (filter = {}) => {
        let result = docs.filter(d => matchesFilter(d, filter));
        const chain = {
            sort() {
                result = [...result].sort((a, b) => b.createdAt - a.createdAt);
                return chain;
            },
            limit(n) {
                result = result.slice(0, n);
                return chain;
            },
            lean() {
                return Promise.resolve(result);
            }
        };
        return chain;
    };

    Expense.findByIdAndUpdate = (id, updates) => ({
        lean() {
            const idx = docs.findIndex(d => d._id.toString() === id);
            if (idx === -1) return Promise.resolve(null);
            docs[idx] = { ...docs[idx], ...updates, updatedAt: new Date() };
            return Promise.resolve(docs[idx]);
        }
    });

    Expense.findByIdAndDelete = (id) => ({
        lean() {
            const idx = docs.findIndex(d => d._id.toString() === id);
            if (idx === -1) return Promise.resolve(null);
            const [removed] = docs.splice(idx, 1);
            return Promise.resolve(removed);
        }
    });

    Expense.aggregate = async (pipeline = []) => {
        let filtered = [...docs];
        for (const stage of pipeline) {
            if (stage.$match?.category) {
                filtered = filtered.filter(d => d.category === stage.$match.category);
            }
        }
        const totals = new Map();
        for (const d of filtered) {
            totals.set(d.type, (totals.get(d.type) || 0) + d.amount);
        }
        return Array.from(totals.entries()).map(([_id, total]) => ({ _id, total }));
    };

    return {
        restore() {
            Expense.create = origCreate;
            Expense.find = origFind;
            Expense.findByIdAndUpdate = origFindByIdAndUpdate;
            Expense.findByIdAndDelete = origFindByIdAndDelete;
            Expense.aggregate = origAggregate;
        }
    };
}

// Dispatch an in-process HTTP request through Express without opening a network socket
function invokeApp(app, { method = "GET", url = "/", body } = {}) {
    return new Promise((resolve, reject) => {
        const socket = new PassThrough();
        const req = new http.IncomingMessage(socket);
        req.method = method;
        req.url = url;
        req.headers = { host: "localhost" };

        if (body !== undefined) {
            const raw = Buffer.from(JSON.stringify(body));
            req.headers["content-type"] = "application/json";
            req.headers["content-length"] = String(raw.length);
            process.nextTick(() => {
                req.push(raw);
                req.push(null);
            });
        } else {
            process.nextTick(() => req.push(null));
        }

        const headers = {};
        const chunks = [];
        const res = new EventEmitter();
        res.statusCode = 200;
        res.locals = {};
        res.setHeader = (k, v) => { headers[k.toLowerCase()] = v; };
        res.getHeader = (k) => headers[k.toLowerCase()];
        res.removeHeader = (k) => { delete headers[k.toLowerCase()]; };
        res.writeHead = (code, hdrs = {}) => {
            res.statusCode = code;
            for (const [k, v] of Object.entries(hdrs)) {
                headers[k.toLowerCase()] = v;
            }
            return res;
        };
        res.write = (chunk) => {
            chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
            return true;
        };
        res.end = (chunk) => {
            if (chunk) res.write(chunk);
            const text = Buffer.concat(chunks).toString("utf8");
            let json = null;
            try {
                json = JSON.parse(text);
            } catch {
                // plain text response
            }
            resolve({ status: res.statusCode, text, json, headers });
        };

        app.handle(req, res, (err) => {
            if (err) reject(err);
        });
    });
}

describe("Tool definitions and functions", () => {
    let store;

    beforeEach(() => {
        store = createMockStore();
    });

    afterEach(() => {
        store.restore();
    });

    it("defines all expected LLM tools", () => {
        const names = tools.map(t => t.function.name);
        assert.deepEqual(names, [
            "addExpense",
            "getExpenses",
            "updateExpense",
            "deleteExpense",
            "getTotalExpenses"
        ]);
    });

    it("adds, shows, updates, totals, and deletes expenses via executeTool", async () => {
        const added = await executeTool("addExpense", JSON.stringify({
            amount: 120,
            type: "expense",
            category: "food",
            description: "Lunch coffee"
        }));
        assert.equal(added.success, true);
        assert.equal(added.data.amount, 120);
        const id = added.data.id;

        await executeTool("addExpense", JSON.stringify({
            amount: 5000,
            type: "gain",
            category: "salary",
            description: "Freelance payout"
        }));

        const shown = await executeTool("getExpenses", JSON.stringify({
            category: "food",
            search: "coffee"
        }));
        assert.equal(shown.success, true);
        assert.equal(shown.count, 1);
        assert.equal(shown.data[0].id, id);

        const updated = await executeTool("updateExpense", JSON.stringify({
            id,
            amount: 150,
            description: "Lunch coffee and sandwich"
        }));
        assert.equal(updated.success, true);
        assert.equal(updated.data.amount, 150);
        assert.equal(updated.data.description, "Lunch coffee and sandwich");

        const totals = await executeTool("getTotalExpenses", "");
        assert.equal(totals.success, true);
        assert.equal(totals.totalExpense, 150);
        assert.equal(totals.totalGain, 5000);
        assert.equal(totals.balance, 4850);

        const deleted = await executeTool("deleteExpense", JSON.stringify({ id }));
        assert.equal(deleted.success, true);

        const afterDelete = await executeTool("getExpenses", "{}");
        assert.equal(afterDelete.count, 1);
    });

    it("returns structured errors on invalid inputs", async () => {
        const badAmount = await executeTool("addExpense", JSON.stringify({
            amount: -10,
            type: "expense",
            category: "food",
            description: "Invalid"
        }));
        assert.equal(badAmount.success, false);
        assert.match(badAmount.error, /Invalid amount/);

        const badId = await executeTool("updateExpense", JSON.stringify({
            id: "not-an-object-id",
            amount: 50
        }));
        assert.equal(badId.success, false);
        assert.match(badId.error, /Invalid transaction id/);

        const notFound = await executeTool("updateExpense", JSON.stringify({
            id: new mongoose.Types.ObjectId().toString(),
            amount: 50
        }));
        assert.equal(notFound.success, false);
        assert.match(notFound.error, /Transaction not found/);

        const unknown = await executeTool("nonExistentTool", "{}");
        assert.equal(unknown.success, false);
        assert.match(unknown.error, /Unknown tool/);
    });
});

describe("HTTP endpoints and LLM tool-calling loop", () => {
    let store;
    let app;
    let mockCompletions;

    beforeEach(() => {
        store = createMockStore();
        process.env.GROQ = "test-key";

        mockCompletions = [];
        const groqPath = require.resolve("groq-sdk");
        require.cache[groqPath] = {
            id: groqPath,
            filename: groqPath,
            loaded: true,
            exports: function MockGroq() {
                return {
                    chat: {
                        completions: {
                            create: async () => {
                                if (mockCompletions.length === 0) {
                                    throw new Error("No mock LLM response queued");
                                }
                                return mockCompletions.shift();
                            }
                        }
                    }
                };
            }
        };

        delete require.cache[require.resolve("../src/controller")];
        delete require.cache[require.resolve("../src/route")];
        delete require.cache[require.resolve("../src/app")];
        app = require("../src/app");
    });

    afterEach(() => {
        store.restore();
    });

    it("handles /check, /expenses, /show, and /chat multi-step add -> show -> update", async () => {
        const checkRes = await invokeApp(app, { method: "GET", url: "/check" });
        assert.equal(checkRes.status, 200);
        assert.equal(checkRes.text, "running");

        // 1. Add via LLM tool call
        mockCompletions.push(
            {
                choices: [{
                    message: {
                        role: "assistant",
                        content: null,
                        tool_calls: [{
                            id: "call_1",
                            type: "function",
                            function: {
                                name: "addExpense",
                                arguments: JSON.stringify({
                                    amount: 200,
                                    type: "expense",
                                    category: "travel",
                                    description: "Uber ride"
                                })
                            }
                        }]
                    }
                }],
                usage: { total_tokens: 100 }
            },
            {
                choices: [{
                    message: {
                        role: "assistant",
                        content: "Added 200 travel expense for Uber ride."
                    }
                }],
                usage: { total_tokens: 50 }
            }
        );

        const addChatRes = await invokeApp(app, {
            method: "POST",
            url: "/chat",
            body: { message: "Spent 200 on Uber ride" }
        });
        assert.equal(addChatRes.status, 200);
        assert.deepEqual(addChatRes.json.tools_used, ["addExpense"]);
        assert.equal(addChatRes.json.total_tokens, 150);

        // Verify via /show REST endpoint
        const showRes = await invokeApp(app, { method: "GET", url: "/show" });
        assert.equal(showRes.status, 200);
        assert.equal(showRes.json.count, 1);
        const createdId = showRes.json.data[0].id;

        // 2. Multi-turn tool call: getExpenses -> updateExpense
        mockCompletions.push(
            {
                choices: [{
                    message: {
                        role: "assistant",
                        content: null,
                        tool_calls: [{
                            id: "call_2",
                            type: "function",
                            function: {
                                name: "getExpenses",
                                arguments: JSON.stringify({ search: "Uber" })
                            }
                        }]
                    }
                }],
                usage: { total_tokens: 80 }
            },
            {
                choices: [{
                    message: {
                        role: "assistant",
                        content: null,
                        tool_calls: [{
                            id: "call_3",
                            type: "function",
                            function: {
                                name: "updateExpense",
                                arguments: JSON.stringify({
                                    id: createdId,
                                    amount: 250
                                })
                            }
                        }]
                    }
                }],
                usage: { total_tokens: 90 }
            },
            {
                choices: [{
                    message: {
                        role: "assistant",
                        content: "Updated your Uber ride expense to 250."
                    }
                }],
                usage: { total_tokens: 40 }
            }
        );

        const updateChatRes = await invokeApp(app, {
            method: "POST",
            url: "/chat",
            body: { message: "Update my Uber ride to 250" }
        });
        assert.equal(updateChatRes.status, 200);
        assert.deepEqual(updateChatRes.json.tools_used, ["getExpenses", "updateExpense"]);
        assert.equal(updateChatRes.json.total_tokens, 210);

        // Verify updated amount via /expenses
        const expensesRes = await invokeApp(app, { method: "GET", url: "/expenses" });
        assert.equal(expensesRes.status, 200);
        assert.equal(expensesRes.json.data[0].amount, 250);
    });

    it("supports direct REST CRUD endpoints (/expenses)", async () => {
        const createRes = await invokeApp(app, {
            method: "POST",
            url: "/expenses",
            body: {
                amount: 99,
                type: "expense",
                category: "shopping",
                description: "Book"
            }
        });
        assert.equal(createRes.status, 201);
        const id = createRes.json.data.id;

        const patchRes = await invokeApp(app, {
            method: "PATCH",
            url: `/expenses/${id}`,
            body: { amount: 149, description: "Hardcover Book" }
        });
        assert.equal(patchRes.status, 200);
        assert.equal(patchRes.json.data.amount, 149);
        assert.equal(patchRes.json.data.description, "Hardcover Book");

        const deleteRes = await invokeApp(app, {
            method: "DELETE",
            url: `/expenses/${id}`
        });
        assert.equal(deleteRes.status, 200);
    });

    it("returns 400 when /chat message is missing", async () => {
        const res = await invokeApp(app, {
            method: "POST",
            url: "/chat",
            body: {}
        });
        assert.equal(res.status, 400);
    });
});
