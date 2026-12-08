const express=require("express");
const cookie=require("cookie-parser");
const app=express();
app.use(express.json());
app.use(express.urlencoded({extended:true}));
app.use(cookie());

const route=require("./route");

app.use("/",route);

module.exports=app;