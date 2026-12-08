# Expense Tracker with LLM Tool Calling

A Node.js + Express + MongoDB expense tracker built to learn **LLM API handling**, **tool definitions (JSON Schema)**, **tool functions**, and the **multi-step tool-calling loop** using the `groq-sdk`.

## Features

- **Natural-language assistant (`POST /chat`)** powered by Groq chat completions with tool calling:
  - Add expenses and gains (`addExpense`)
  - Show and filter recent transactions (`getExpenses`)
  - Update existing transactions via multi-step lookup (`getExpenses` → `updateExpense`)
  - Delete transactions (`deleteExpense`)
  - Calculate total expenses, total gains, and net balance (`getTotalExpenses`)
- **Direct REST endpoints** (`/show`, `/expenses`) reusing the same validated tool functions.
- **Automated unit & endpoint tests** using Node's built-in test runner (`node --test`).

---

## Project Structure

```text
├── server.js               # Entry point: loads .env, connects DB, starts Express server
├── src/
│   ├── app.js              # Express app & JSON/urlencoded/cookie middleware
│   ├── mongoose.js         # MongoDB connection setup
│   ├── model.js            # Mongoose Expense schema & enums (TRANSACTION_TYPES, CATEGORIES)
│   ├── tools.js            # LLM tool schemas (tools), tool functions, registry & executeTool
│   ├── controller.js       # LLM chat tool-calling loop & REST route handlers
│   └── route.js            # Express route definitions
└── test/
    └── expense.test.js     # Unit & integration tests (mocked MongoDB & Groq SDK)
```

---

## How Tool Calling Works Here

1. **Tool Definitions (`src/tools.js`)**: `tools` defines each function's `name`, `description`, and JSON Schema `parameters` sent to Groq.
2. **Initial LLM Call (`src/controller.js`)**: `chat` sends `[system, ...history, user]` + `tools` with `tool_choice: "auto"`.
3. **Tool Execution Loop (`src/controller.js`)**:
   - While the model returns `tool_calls`, `executeTool(toolName, args)` runs the matching JavaScript function against MongoDB.
   - Each result is appended to `messages` with `role: "tool"` and `tool_call_id`.
   - The updated `messages` array is sent back to Groq (up to `MAX_TOOL_ROUNDS = 5`).
   - For updates/deletes without an explicit ID, the system prompt instructs the model to call `getExpenses` first to find the matching transaction `id`, then call `updateExpense` or `deleteExpense`.
4. **Final Response**: Once the model returns a regular assistant message with no `tool_calls`, the API responds with `{ response, tools_used, total_tokens }`.

---

## Setup

### 1. Install dependencies

```bash
npm install
```

### 2. Configure `.env`

Create a `.env` file in the project root:

```env
GROQ=your_groq_api_key
MONGO=your_mongodb_connection_string
PORT=3000
# Optional (defaults to openai/gpt-oss-120b)
GROQ_MODEL=openai/gpt-oss-120b
```

### 3. Run the server

```bash
# Production
npm start

# Development (auto-reload with nodemon)
npm run dev
```

### 4. Run tests

```bash
npm test
```

---

## API Reference

### Health Check

- `GET /check` → returns `"running"`

### LLM Chat Endpoint

- `POST /chat` (also accepts `GET /chat` with `?message=...`)

Request body:

```json
{
  "message": "Spent 200 on Uber ride",
  "history": [
    { "role": "user", "content": "Hi" },
    { "role": "assistant", "content": "Hello! How can I help with your expenses?" }
  ]
}
```

> `history` is optional. Only `"user"` and `"assistant"` messages with non-empty string content are kept by `sanitizeHistory`.

Example response:

```json
{
  "response": "Added ₹200 travel expense for Uber ride.",
  "tools_used": ["addExpense"],
  "total_tokens": 150
}
```

#### Example Chat Requests

```bash
# Add an expense
curl -X POST http://localhost:3000/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "I spent 120 on coffee"}'

# Show expenses
curl -X POST http://localhost:3000/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "Show my recent food expenses"}'

# Update an expense (multi-step: getExpenses -> updateExpense)
curl -X POST http://localhost:3000/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "Update my coffee expense to 150"}'

# Get totals and balance
curl -X POST http://localhost:3000/chat \
  -H "Content-Type: application/json" \
  -d '{"message": "What is my total expense and balance?"}'
```

### Direct REST Endpoints

| Method | Path | Description |
| :--- | :--- | :--- |
| `GET` | `/show` | List transactions (supports `?type=`, `?category=`, `?search=`, `?limit=`) |
| `GET` | `/expenses` | Alias for `/show` |
| `POST` | `/expenses` | Create a transaction (`amount`, `type`, `category`, `description`) |
| `PATCH` / `PUT` | `/expenses/:id` | Update any subset of `amount`, `type`, `category`, `description` |
| `DELETE` | `/expenses/:id` | Delete a transaction by ID |

### Valid Field Values

- **`type`**: `"expense"`, `"gain"`
- **`category`**: `"food"`, `"travel"`, `"shopping"`, `"salary"`, `"other"`
- **`amount`**: positive number (`> 0`)
- **`description`**: non-empty string
