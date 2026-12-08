const mongoose = require("mongoose");

if (!process.env.MONGO) {
    console.warn("⚠️ MONGO connection string is missing in .env");
} else {
    mongoose.connect(process.env.MONGO);
}

const db = mongoose.connection;

db.on("error", (err) => {
    console.error(`🚫 Mongo connection failed: ${err}`);
});

db.once("open", () => {
    console.log(`✅ MongoDB Connected (port ${process.env.PORT || 3000})`);
});

module.exports = db;
