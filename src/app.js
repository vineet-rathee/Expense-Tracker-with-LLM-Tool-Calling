const express=require("express");
const cookie=require("cookie-parser");

const app=express();
app.use(express.json());
app.use(express.static("public"));

const chatRoute=require("./routes/chat.route")

app.use("/",chatRoute);

module.exports=app;
