import express from 'express';
import auth from '../middleware/auth.js';
import Interview from '../models/Interview.js';
import OpenAI from 'openai';
import multer from 'multer';
import { PDFParse } from 'pdf-parse';

const router = express.Router();

const upload = multer({ storage: multer.memoryStorage() });

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY || 'mock',
});

// Start a new interview
router.post('/start', auth, upload.single('resume'), async (req, res) => {
  const { role, experienceLevel, type } = req.body;
  let resumeText = '';

  try {
    if (req.file && req.file.mimetype === 'application/pdf') {
      const parser = new PDFParse(new Uint8Array(req.file.buffer));
      await parser.load();
      resumeText = await parser.getText();
    }

    const interview = new Interview({
      user: req.user.id,
      role,
      experienceLevel,
      type,
      resumeText,
      history: []
    });

    let prompt = `You are a professional interviewer for a ${experienceLevel} ${role} role. The interview type is ${type}. `;
    if (resumeText) {
      prompt += `The candidate has provided a resume. Here is the text extracted from their resume:\n"""${resumeText.substring(0, 3000)}"""\nBase your questions partially on their resume if relevant. `;
    }
    prompt += `Start by asking the first interview question. Be realistic, professional, and do not provide any feedback yet, just ask the question. Keep it concise.`;

    let initialQuestion = "Tell me about yourself and your experience with this role.";
    
    if (process.env.GEMINI_API_KEY) {
      try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: prompt }] },
            contents: [{ role: 'user', parts: [{ text: "Start the interview by asking the first question." }] }]
          })
        });
        const data = await response.json();
        if (data.candidates && data.candidates[0]) {
          initialQuestion = data.candidates[0].content.parts[0].text;
        }
      } catch (err) {
        console.error("Gemini API Error (/start):", err.message);
      }
    }

    interview.history.push({ role: 'system', content: prompt });
    interview.history.push({ role: 'ai', content: initialQuestion });
    await interview.save();

    res.json(interview);
  } catch (error) {
    console.error("Error in /start:", error);
    res.status(500).json({ error: error.message });
  }
});

// Submit an answer and get next question
router.post('/:id/answer', auth, async (req, res) => {
  const { answer } = req.body;
  try {
    const interview = await Interview.findById(req.params.id);
    if (!interview) return res.status(404).json({ error: 'Interview not found' });
    if (interview.user.toString() !== req.user.id) return res.status(401).json({ error: 'Unauthorized' });

    interview.history.push({ role: 'user', content: answer });

    const evaluationPrompt = `You are the interviewer. The user just answered.
Evaluate their answer and provide the next question.
Keep the conversation going naturally. If they struggled, adapt the difficulty.
IMPORTANT: DO NOT repeat any previous questions. Ask a completely new, relevant question based on their answer.
Format your response exactly as a JSON object with this structure:
{ 
  "feedback": { "score": <0-10>, "clarity": "<short string>", "confidence": "<short string>", "suggestions": "<short string>" }, 
  "nextQuestion": "<your next question or response as the interviewer>" 
}`;

    // Gemini payload requires alternating user/model roles
    const geminiContents = [];
    interview.history.forEach(msg => {
      if (msg.role === 'ai') geminiContents.push({ role: 'model', parts: [{ text: msg.content }] });
      else if (msg.role === 'user') geminiContents.push({ role: 'user', parts: [{ text: msg.content }] });
    });

    let mockQuestions = [];
    const roleLower = interview.role.toLowerCase();
    
    if (roleLower.includes('frontend') || roleLower.includes('react') || roleLower.includes('ui')) {
      mockQuestions = [
        "What is the virtual DOM in React and how does it actually improve performance?",
        "Can you explain the difference between state and props, and when you would use each?",
        "How do you handle state management in a large-scale frontend application?",
        "What are some common ways to optimize a web application's loading speed and Core Web Vitals?",
        "Explain how CORS works and why it is important for frontend developers to understand.",
        "Can you describe your experience with responsive design and modern CSS techniques like Flexbox or Grid?",
        "What are React Hooks? Can you explain how the useEffect hook works under the hood?",
        "How do you ensure your web application is accessible to all users?",
        "Describe a time you had to debug a tricky UI rendering issue. What was your process?",
        "What is Server-Side Rendering versus Client-Side Rendering, and when would you use SSR?"
      ];
    } else if (roleLower.includes('backend') || roleLower.includes('node') || roleLower.includes('api')) {
      mockQuestions = [
        "How do you design a truly RESTful API? What are the key principles you follow?",
        "Explain the main differences between SQL and NoSQL databases. When would you choose one over the other?",
        "If you noticed a database query was performing very slowly in production, how would you go about optimizing it?",
        "Can you describe how JWT authentication works under the hood?",
        "What is a microservices architecture, and what are its biggest trade-offs compared to a monolith?",
        "How do you handle caching in a backend system to reduce load on the database?",
        "Explain the concept of message queues. When would you implement something like RabbitMQ or Kafka?",
        "How do you ensure secure password storage and protect against SQL injection?",
        "Describe a time you had to scale a backend service to handle a sudden spike in traffic.",
        "What is Docker, and how does containerization benefit backend development and deployment?"
      ];
    } else {
      mockQuestions = [
        "That makes sense. Can you explain how you would handle scaling this approach?",
        "What was the most challenging technical obstacle you faced in a recent project, and how did you overcome it?",
        "How do you prioritize your tasks when you have multiple tight deadlines?",
        "Describe a time when you disagreed with a team member on a technical decision. How did you handle it?",
        "What is your approach to testing and ensuring your code is production-ready?",
        "How do you stay updated with the latest technologies and framework changes in your field?",
        "Can you walk me through your typical debugging process when faced with a critical production issue?",
        "Tell me about a time you failed or made a mistake on a project. What did you learn from it?",
        "How do you communicate complex technical concepts to non-technical stakeholders?",
        "Describe a situation where you had to learn a new technology or programming language very quickly."
      ];
    }

    // Filter out questions that the AI has already asked in this session
    const askedQuestions = interview.history.map(m => m.content);
    const availableQuestions = mockQuestions.filter(q => !askedQuestions.includes(q));
    
    // Pick a random question from the available ones
    const fallbackQuestion = "Thank you for all those details. That covers all my technical questions. Do you have any questions for me?";
    const finalSignOff = "I appreciate your time today. We will be in touch soon with the next steps. Please click the End Interview button to generate your report.";
    
    let randomQuestion = fallbackQuestion;
    
    if (availableQuestions.length > 0) {
      randomQuestion = availableQuestions[Math.floor(Math.random() * availableQuestions.length)];
    } else if (askedQuestions.includes(fallbackQuestion)) {
      randomQuestion = finalSignOff;
    }

    // Dynamic Mock Feedback Evaluation
    const wordCount = answer.split(' ').length;
    const lowerAnswer = answer.toLowerCase();
    
    let mockScore = 7 + Math.floor(Math.random() * 3); // 7-9
    let mockClarity = "Good";
    let mockConfidence = "High";
    let mockSuggestions = "Try to provide a specific real-world example next time to strengthen your answer.";

    if (lowerAnswer.includes('dont know') || lowerAnswer.includes("don't know") || lowerAnswer.includes('not sure') || lowerAnswer.includes('forgot') || lowerAnswer.includes('skip')) {
      mockScore = 3 + Math.floor(Math.random() * 2); // 3-4
      mockClarity = "Poor";
      mockConfidence = "Low";
      mockSuggestions = "It's okay to admit you don't know, but always try to talk about what you DO know related to the topic, or explain how you would figure it out.";
    } else if (wordCount < 10) {
      mockScore = 5 + Math.floor(Math.random() * 2); // 5-6
      mockClarity = "Average";
      mockConfidence = "Medium";
      mockSuggestions = "Your answer was too brief. In a real interview, you should elaborate on your reasoning and demonstrate your technical depth.";
    } else if (wordCount > 50) {
      mockScore = 8 + Math.floor(Math.random() * 2); // 8-9
      mockClarity = "Excellent";
      mockConfidence = "High";
      mockSuggestions = "Great, detailed answer! You communicated your points clearly and showed strong understanding.";
    }

    let aiResponse = {
      feedback: { score: mockScore, clarity: mockClarity, confidence: mockConfidence, suggestions: mockSuggestions },
      nextQuestion: randomQuestion
    };

    if (process.env.GEMINI_API_KEY) {
      try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: evaluationPrompt }] },
            contents: geminiContents,
            generationConfig: { responseMimeType: "application/json" }
          })
        });
        const data = await response.json();
        if (data.candidates && data.candidates[0]) {
          aiResponse = JSON.parse(data.candidates[0].content.parts[0].text);
        }
      } catch (err) {
        console.error("Gemini API Error (/answer):", err.message);
      }
    }

    interview.history.push({ role: 'feedback', content: `Score: ${aiResponse.feedback.score}/10. ${aiResponse.feedback.suggestions}` });
    interview.history.push({ role: 'ai', content: aiResponse.nextQuestion });
    
    await interview.save();

    res.json({
      feedback: aiResponse.feedback,
      nextQuestion: aiResponse.nextQuestion,
      history: interview.history
    });
  } catch (error) {
    console.error("Error in /answer:", error);
    res.status(500).json({ error: error.message });
  }
});

// End interview and generate final report
router.post('/:id/end', auth, async (req, res) => {
  try {
    const interview = await Interview.findById(req.params.id);
    if (!interview) return res.status(404).json({ error: 'Interview not found' });
    if (interview.user.toString() !== req.user.id) return res.status(401).json({ error: 'Unauthorized' });

    const messages = interview.history.filter(m => ['ai', 'user'].includes(m.role)).map(msg => {
      return `${msg.role === 'ai' ? 'Interviewer' : 'Candidate'}: ${msg.content}`;
    }).join('\n');

    const prompt = `Review the following interview transcript and provide a final comprehensive evaluation.
Transcript:
${messages}

Provide your response EXACTLY as a JSON object with this structure:
{
  "overallScore": <0-100>,
  "technicalScore": <0-100>,
  "communicationScore": <0-100>,
  "strengths": ["<strength1>", "<strength2>"],
  "weaknesses": ["<weakness1>", "<weakness2>"],
  "feedbackData": {
    "summary": "<string>",
    "grammarIssues": "<string>",
    "toneAnalysis": "<string>",
    "recommendedPracticeAreas": ["<area1>", "<area2>"]
  }
}`;

    const userMessages = interview.history.filter(m => m.role === 'user');
    const wordCount = userMessages.reduce((acc, msg) => acc + msg.content.split(' ').length, 0);
    const hasGoodLength = wordCount > 50;
    
    let strengths = ["Clear communication style"];
    let weaknesses = [];
    
    if (wordCount < 20) {
      weaknesses.push("Answers were too brief. Try to elaborate more.");
      strengths.push("Concise responses");
    } else {
      strengths.push("Provided detailed, comprehensive answers");
      if (userMessages.some(m => m.content.toLowerCase().includes('i dont know') || m.content.toLowerCase().includes('not sure'))) {
        weaknesses.push("Showed hesitation on some technical topics.");
      } else {
        weaknesses.push("Could improve on structuring answers (e.g., using the STAR method).");
      }
    }

    let finalReport = {
      overallScore: hasGoodLength ? 85 : 65,
      technicalScore: hasGoodLength ? 80 : 60,
      communicationScore: hasGoodLength ? 90 : 70,
      strengths: strengths,
      weaknesses: weaknesses,
      feedbackData: { 
        summary: `Based on your interview for the ${interview.role} role, you showed good potential. You provided ${userMessages.length} answers totaling approximately ${wordCount} words. ${hasGoodLength ? 'Your detailed responses showed strong knowledge.' : 'However, your answers were very brief, which makes it hard to accurately gauge your technical depth.'} Keep practicing to build confidence.`, 
        grammarIssues: "A few minor pauses, but overall spoken grammar was clear.", 
        toneAnalysis: "Professional and polite.", 
        recommendedPracticeAreas: [
          `Advanced ${interview.role} concepts`, 
          "Behavioral STAR method formatting",
          "System Design and Architecture"
        ] 
      }
    };

    const geminiContents = [{ role: 'user', parts: [{ text: prompt }] }];
    
    if (process.env.GEMINI_API_KEY) {
      try {
        const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            contents: geminiContents,
            generationConfig: { responseMimeType: "application/json" }
          })
        });
        const data = await response.json();
        if (data.candidates && data.candidates[0]) {
          finalReport = JSON.parse(data.candidates[0].content.parts[0].text);
        }
      } catch (err) {
        console.error("Gemini API Error (/end):", err.message);
      }
    }

    interview.overallScore = finalReport.overallScore;
    interview.technicalScore = finalReport.technicalScore;
    interview.communicationScore = finalReport.communicationScore;
    interview.strengths = finalReport.strengths;
    interview.weaknesses = finalReport.weaknesses;
    interview.feedbackData = finalReport.feedbackData;
    interview.completed = true;

    await interview.save();
    res.json(interview);
  } catch (error) {
    console.error("Error in /end:", error);
    res.status(500).json({ error: error.message });
  }
});

// Get user interviews
router.get('/history', auth, async (req, res) => {
  try {
    const interviews = await Interview.find({ user: req.user.id }).sort({ createdAt: -1 });
    res.json(interviews);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get single interview
router.get('/:id', auth, async (req, res) => {
  try {
    const interview = await Interview.findById(req.params.id);
    if (!interview || interview.user.toString() !== req.user.id) return res.status(404).json({ error: 'Not found' });
    res.json(interview);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
