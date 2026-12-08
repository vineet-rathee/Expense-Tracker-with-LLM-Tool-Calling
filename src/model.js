const mongoose = require("mongoose");

const TRANSACTION_TYPES = ["expense", "gain"];
const CATEGORIES = ["food", "travel", "shopping", "salary", "other"];

const expenseSchema = new mongoose.Schema({
    amount: {
        type: Number,
        required: true,
        min: 0.01
    },
    type: {
        type: String,
        enum: TRANSACTION_TYPES,
        required: true
    },
    category: {
        type: String,
        enum: CATEGORIES,
        required: true
    },
    description: {
        type: String,
        trim: true,
        default: ""
    }
}, { timestamps: true });

module.exports = mongoose.model("Expense", expenseSchema);
module.exports.TRANSACTION_TYPES = TRANSACTION_TYPES;
module.exports.CATEGORIES = CATEGORIES;
