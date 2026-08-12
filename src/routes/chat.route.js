const express=require("express");
const route=express.Router();

const controller=require("../controller/chat.controller");
const { resolveObjectURL } = require("node:buffer");

route.post("/chat",controller.reply);

module.exports=route;