const {GoogleGenAI} =require('@google/genai');
const GEMINI_API_KEY = process.env.GEMINI;
const chatModel=require("../models/chat.model");
const ai = new GoogleGenAI({apiKey: process.env.GEMINI});


const {Groq}= require("groq-sdk");
const groq = new Groq({ apiKey: process.env.GROQ });

async function reply(req,res){

  try{
    const {message}=req.body;

    const history=await chatModel.find();

    const context={
      history,
      ques:message,
    };
    
    const response = await groq.chat.completions.create({
      messages: [
        {
          role: "user",
          content: JSON.stringify(context)
        },
      ],
      model: "openai/gpt-oss-20b",
    });

    const user=await chatModel.create({
      role:"user",
      message:message,
    })

    const model=await chatModel.create({
      role:"model",
      message:response.choices[0]?.message?.content || "",
    })

    console.log(response.choices[0]?.message?.content || "");
    res.json({
      reply:response.choices[0]?.message?.content || "",
    })
  }
  catch(err){
    console.log(err);
    res.json({
      reply:"error occured",
    })
  }

}

module.exports={reply};
