const mongoose=require("mongoose");

const user=new mongoose.create({
    username:{
        type:String,
        required:true,
        unique:true,
    },
    email:{
        type:String,
        unique:true,
    },
    password:{
        
    }
})