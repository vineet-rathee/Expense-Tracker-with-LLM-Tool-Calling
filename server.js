require("dotenv").config();
const app=require("./src/app");
// const mongoose=require("./src/configs/mongoose");

app.listen(process.env.PORT,()=>{
    console.log("server is running");
})