const {GoogleGenAI} =require('@google/genai');
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

const ai = new GoogleGenAI({apiKey: process.env.GEMINI});

async function reply(req,res){

    const {message}=req.body;
    const response = await ai.interactions.create({
    model: "gemini-3.6-flash",
    input: message
    });


  console.log(response);
  res.json({
    reply:response.output_text,
  })

}

module.exports={reply};