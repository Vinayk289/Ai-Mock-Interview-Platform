import dotenv from 'dotenv';
dotenv.config();
import OpenAI from 'openai';

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY
});

async function test() {
  try {
    const completion = await openai.chat.completions.create({
      messages: [{ role: "system", content: "Say hello" }],
      model: "gpt-3.5-turbo",
    });
    console.log("Success:", completion.choices[0].message.content);
  } catch (error) {
    console.error("Error:", error.message);
  }
}

test();
