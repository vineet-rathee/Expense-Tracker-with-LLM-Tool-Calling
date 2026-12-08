const mongoose = require("mongoose");
const Expense = require("./model");
const { TRANSACTION_TYPES, CATEGORIES } = require("./model");

// 1. Tool Definitions (JSON Schemas sent to the LLM)
const tools = [
    {
        type: "function",
        function: {
            name: "addExpense",
            description: "Add a new expense or gain transaction.",
            parameters: {
                type: "object",
                properties: {
                    amount: {
                        type: "number",
                        description: "Positive transaction amount."
                    },
                    type: {
                        type: "string",
                        enum: TRANSACTION_TYPES,
                        description: "Whether money was spent ('expense') or earned ('gain')."
                    },
                    category: {
                        type: "string",
                        enum: CATEGORIES,
                        description: "Category of the transaction."
                    },
                    description: {
                        type: "string",
                        description: "Short note describing the transaction."
                    }
                },
                required: ["amount", "type", "category", "description"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "getExpenses",
            description: "Show/fetch recent transactions. Supports optional filtering by type, category, keyword search, or limit. Returns each transaction's id so it can be updated or deleted.",
            parameters: {
                type: "object",
                properties: {
                    type: {
                        type: "string",
                        enum: TRANSACTION_TYPES,
                        description: "Optional filter by 'expense' or 'gain'."
                    },
                    category: {
                        type: "string",
                        enum: CATEGORIES,
                        description: "Optional filter by category."
                    },
                    search: {
                        type: "string",
                        description: "Optional keyword to match in the transaction description."
                    },
                    limit: {
                        type: "number",
                        description: "Maximum number of transactions to return (default 20, max 100)."
                    }
                },
                required: []
            }
        }
    },
    {
        type: "function",
        function: {
            name: "updateExpense",
            description: "Update an existing expense or gain transaction by its id. Only provide the fields that need to change.",
            parameters: {
                type: "object",
                properties: {
                    id: {
                        type: "string",
                        description: "The MongoDB _id of the transaction to update."
                    },
                    amount: {
                        type: "number",
                        description: "Updated positive transaction amount."
                    },
                    type: {
                        type: "string",
                        enum: TRANSACTION_TYPES,
                        description: "Updated type ('expense' or 'gain')."
                    },
                    category: {
                        type: "string",
                        enum: CATEGORIES,
                        description: "Updated category."
                    },
                    description: {
                        type: "string",
                        description: "Updated description."
                    }
                },
                required: ["id"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "deleteExpense",
            description: "Delete an existing transaction by its id.",
            parameters: {
                type: "object",
                properties: {
                    id: {
                        type: "string",
                        description: "The MongoDB _id of the transaction to delete."
                    }
                },
                required: ["id"]
            }
        }
    },
    {
        type: "function",
        function: {
            name: "getTotalExpenses",
            description: "Calculate total expenses, total gains, and net balance. Optionally filter by category.",
            parameters: {
                type: "object",
                properties: {
                    category: {
                        type: "string",
                        enum: CATEGORIES,
                        description: "Optional category to calculate totals for."
                    }
                },
                required: []
            }
        }
    }
];

// Shared validation helper for add and update operations
function validateTransactionFields(fields, { requireAll = false } = {}) {
    const validated = {};

    if (requireAll || fields.amount !== undefined) {
        const amount = Number(fields.amount);
        if (!Number.isFinite(amount) || amount <= 0) {
            throw new Error("Invalid amount: must be a positive number");
        }
        validated.amount = amount;
    }

    if (requireAll || fields.type !== undefined) {
        if (!TRANSACTION_TYPES.includes(fields.type)) {
            throw new Error(`Invalid type: must be one of ${TRANSACTION_TYPES.join(", ")}`);
        }
        validated.type = fields.type;
    }

    if (requireAll || fields.category !== undefined) {
        if (!CATEGORIES.includes(fields.category)) {
            throw new Error(`Invalid category: must be one of ${CATEGORIES.join(", ")}`);
        }
        validated.category = fields.category;
    }

    if (requireAll || fields.description !== undefined) {
        if (typeof fields.description !== "string" || !fields.description.trim()) {
            throw new Error("Invalid description: must be a non-empty string");
        }
        validated.description = fields.description.trim();
    }

    return validated;
}

function formatTransaction(doc) {
    return {
        id: doc._id.toString(),
        amount: doc.amount,
        type: doc.type,
        category: doc.category,
        description: doc.description,
        createdAt: doc.createdAt,
        updatedAt: doc.updatedAt
    };
}

// 2. Actual Tool Functions
async function addExpense(args = {}) {
    const payload = validateTransactionFields(args, { requireAll: true });
    const created = await Expense.create(payload);

    return {
        success: true,
        message: "Transaction added successfully",
        data: formatTransaction(created)
    };
}

async function getExpenses(args = {}) {
    const filter = {};

    if (args.type !== undefined && args.type !== "") {
        if (!TRANSACTION_TYPES.includes(args.type)) {
            throw new Error(`Invalid type filter: must be one of ${TRANSACTION_TYPES.join(", ")}`);
        }
        filter.type = args.type;
    }

    if (args.category !== undefined && args.category !== "") {
        if (!CATEGORIES.includes(args.category)) {
            throw new Error(`Invalid category filter: must be one of ${CATEGORIES.join(", ")}`);
        }
        filter.category = args.category;
    }

    if (typeof args.search === "string" && args.search.trim()) {
        const escaped = args.search.trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        filter.description = { $regex: escaped, $options: "i" };
    }

    const parsedLimit = Number(args.limit);
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0
        ? Math.min(Math.floor(parsedLimit), 100)
        : 20;

    const expenses = await Expense.find(filter)
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean();

    return {
        success: true,
        count: expenses.length,
        data: expenses.map(formatTransaction)
    };
}

async function updateExpense(args = {}) {
    if (typeof args.id !== "string" || !mongoose.Types.ObjectId.isValid(args.id)) {
        throw new Error("Invalid transaction id");
    }

    const updates = validateTransactionFields(args, { requireAll: false });
    if (Object.keys(updates).length === 0) {
        throw new Error("Provide at least one field to update (amount, type, category, description)");
    }

    const updated = await Expense.findByIdAndUpdate(args.id, updates, {
        new: true,
        runValidators: true
    }).lean();

    if (!updated) {
        throw new Error("Transaction not found");
    }

    return {
        success: true,
        message: "Transaction updated successfully",
        data: formatTransaction(updated)
    };
}

async function deleteExpense(args = {}) {
    if (typeof args.id !== "string" || !mongoose.Types.ObjectId.isValid(args.id)) {
        throw new Error("Invalid transaction id");
    }

    const deleted = await Expense.findByIdAndDelete(args.id).lean();
    if (!deleted) {
        throw new Error("Transaction not found");
    }

    return {
        success: true,
        message: "Transaction deleted successfully",
        data: formatTransaction(deleted)
    };
}

async function getTotalExpenses(args = {}) {
    const pipeline = [];

    if (args.category !== undefined && args.category !== "") {
        if (!CATEGORIES.includes(args.category)) {
            throw new Error(`Invalid category filter: must be one of ${CATEGORIES.join(", ")}`);
        }
        pipeline.push({ $match: { category: args.category } });
    }

    pipeline.push({
        $group: {
            _id: "$type",
            total: { $sum: "$amount" }
        }
    });

    const result = await Expense.aggregate(pipeline);
    const totalExpense = result.find(x => x._id === "expense")?.total || 0;
    const totalGain = result.find(x => x._id === "gain")?.total || 0;

    return {
        success: true,
        category: args.category || "all",
        totalExpense,
        totalGain,
        balance: totalGain - totalExpense
    };
}

// 3. Tool Registry & Executor
const toolFunctions = {
    addExpense,
    getExpenses,
    updateExpense,
    deleteExpense,
    getTotalExpenses
};

async function executeTool(toolName, rawArguments) {
    try {
        const fn = toolFunctions[toolName];
        if (!fn) {
            throw new Error(`Unknown tool: ${toolName}`);
        }

        const args = typeof rawArguments === "string"
            ? JSON.parse(rawArguments || "{}")
            : (rawArguments || {});

        return await fn(args);
    } catch (error) {
        console.error(`Tool error (${toolName}):`, error);
        return {
            success: false,
            error: error.message || "Tool execution failed"
        };
    }
}

module.exports = {
    tools,
    toolFunctions,
    executeTool,
    addExpense,
    getExpenses,
    updateExpense,
    deleteExpense,
    getTotalExpenses
};
