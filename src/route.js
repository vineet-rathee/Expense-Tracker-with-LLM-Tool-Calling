const express = require("express");
const router = express.Router();
const controller = require("./controller");

router.get("/check", controller.check);

router.post("/chat", controller.chat);
router.get("/chat", controller.chat);

router.get("/show", controller.showExpenses);
router.get("/expenses", controller.showExpenses);
router.post("/expenses", controller.createExpense);
router.patch("/expenses/:id", controller.editExpense);
router.put("/expenses/:id", controller.editExpense);
router.delete("/expenses/:id", controller.removeExpense);

module.exports = router;
