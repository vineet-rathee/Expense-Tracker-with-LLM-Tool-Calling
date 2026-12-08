const Groq = require("groq-sdk");
const {
    tools,
    executeTool,
    addExpense,
    getExpenses,
    updateExpense,
    deleteExpense
} = require("./tools");

const groq = new Groq({
    apiKey: process.env.GROQ
});

const MODEL = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
const MAX_TOOL_ROUNDS = 5;

const SYSTEM_PROMPT = `
You are an expense management assistant.

Use tools according to user intent:
- Use addExpense to add a new expense or gain transaction.
- Use getExpenses to show/search transactions (returns each transaction's id).
- Use updateExpense to update an existing transaction by its id.
- Use deleteExpense to delete an existing transaction by its id.
- Use getTotalExpenses to calculate total expenses, total gains, and balance.

Rules:
- When updating or deleting a transaction and you do not already know its id, first call getExpenses to find the matching transaction and its id, then call updateExpense or deleteExpense.
- If multiple transactions match an update/delete request ambiguously, list the matching options and ask the user which one to update or delete.
- Never claim an operation succeeded without tool confirmation.
- Never invent transaction details or ids.
- Ask for missing required information (for example, amount) before calling addExpense.
- Keep responses concise.
`.trim();

function sanitizeHistory(history) {
    if (!Array.isArray(history)) return [];
    return history
        .filter(
            item =>
                item &&
                (item.role === "user" || item.role === "assistant") &&
                typeof item.content === "string" &&
                item.content.trim().length > 0
        )
        .map(item => ({
            role: item.role,
            content: item.content
        }));
}

function getErrorStatus(error) {
    if (error.message === "Transaction not found") return 404;
    if (
        error.message?.startsWith("Invalid") ||
        error.message?.startsWith("Provide at least one")
    ) {
        return 400;
    }
    return 500;
}

async function check(req, res) {
    res.status(200).send("running");
}

async function chat(req, res) {
    try {
        const message = req.body?.message ?? req.query?.message;

        if (!message || typeof message !== "string" || !message.trim()) {
            return res.status(400).json({
                error: "Message is required"
            });
        }

        const messages = [
            { role: "system", content: SYSTEM_PROMPT },
            ...sanitizeHistory(req.body?.history),
            { role: "user", content: message.trim() }
        ];

        let response = await groq.chat.completions.create({
            model: MODEL,
            messages,
            tools,
            tool_choice: "auto",
            temperature: 0
        });

        let totalTokens = response.usage?.total_tokens || 0;
        const toolsUsed = [];
        let rounds = 0;

        while (response.choices[0]?.message?.tool_calls?.length) {
            if (++rounds > MAX_TOOL_ROUNDS) {
                throw new Error("Maximum tool calls exceeded");
            }

            const assistantMessage = response.choices[0].message;

            messages.push({
                role: "assistant",
                content: assistantMessage.content ?? null,
                tool_calls: assistantMessage.tool_calls
            });

            for (const call of assistantMessage.tool_calls) {
                const toolName = call.function.name;
                toolsUsed.push(toolName);

                const result = await executeTool(toolName, call.function.arguments);

                messages.push({
                    role: "tool",
                    tool_call_id: call.id,
                    content: JSON.stringify(result)
                });
            }

            response = await groq.chat.completions.create({
                model: MODEL,
                messages,
                tools,
                tool_choice: "auto",
                temperature: 0
            });

            totalTokens += response.usage?.total_tokens || 0;
        }

        return res.status(200).json({
            response: response.choices[0]?.message?.content || "",
            tools_used: toolsUsed,
            total_tokens: totalTokens
        });
    } catch (error) {
        console.error("Chat error:", error);
        return res.status(500).json({
            error: "Something went wrong"
        });
    }
}

async function showExpenses(req, res) {
    try {
        const result = await getExpenses(req.query);
        return res.status(200).json(result);
    } catch (error) {
        return res.status(getErrorStatus(error)).json({
            success: false,
            error: error.message
        });
    }
}

async function createExpense(req, res) {
    try {
        const result = await addExpense(req.body);
        return res.status(201).json(result);
    } catch (error) {
        return res.status(getErrorStatus(error)).json({
            success: false,
            error: error.message
        });
    }
}

async function editExpense(req, res) {
    try {
        const result = await updateExpense({
            ...req.body,
            id: req.params.id
        });
        return res.status(200).json(result);
    } catch (error) {
        return res.status(getErrorStatus(error)).json({
            success: false,
            error: error.message
        });
    }
}

async function removeExpense(req, res) {
    try {
        const result = await deleteExpense({ id: req.params.id });
        return res.status(200).json(result);
    } catch (error) {
        return res.status(getErrorStatus(error)).json({
            success: false,
            error: error.message
        });
    }
}

module.exports = {
    check,
    chat,
    showExpenses,
    createExpense,
    editExpense,
    removeExpense
};
