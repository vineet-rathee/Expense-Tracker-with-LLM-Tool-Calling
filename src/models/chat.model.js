const mongoose=require("mongoose");

const chat=new mongoose.Schema({
    role:{
        type:String,
        enum:["user","model"]
    },
    message:String,
},{
    timestamps:true
})

module.exports=mongoose.model("chat",chat);