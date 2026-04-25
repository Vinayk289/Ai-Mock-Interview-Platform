import { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import axios from 'axios';
import { Send, ArrowLeft, Mic, MicOff, Volume2, VolumeX, StopCircle, Award, Radio } from 'lucide-react';

const Interview = () => {
  const { id } = useParams();
  const navigate = useNavigate();
  const [interview, setInterview] = useState(null);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [ending, setEnding] = useState(false);
  const [showReport, setShowReport] = useState(false);
  const [isAiSpeaking, setIsAiSpeaking] = useState(false);
  
  const chatEndRef = useRef(null);
  const recognitionRef = useRef(null);
  const synthRef = useRef(window.speechSynthesis);
  const shouldBeRecordingRef = useRef(false);
  const finalTranscriptRef = useRef('');
  const transcriptRef = useRef('');

  useEffect(() => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (SpeechRecognition) {
      recognitionRef.current = new SpeechRecognition();
      recognitionRef.current.continuous = true;
      recognitionRef.current.interimResults = true;
      recognitionRef.current.lang = 'en-US';

      recognitionRef.current.onresult = (event) => {
        let interim = '';
        let final = '';

        for (let i = event.resultIndex; i < event.results.length; ++i) {
          if (event.results[i].isFinal) {
            final += event.results[i][0].transcript;
          } else {
            interim += event.results[i][0].transcript;
          }
        }
        
        if (final) {
           finalTranscriptRef.current += final + ' ';
        }
        
        const fullTranscript = finalTranscriptRef.current + interim;
        transcriptRef.current = fullTranscript;
        setInput(fullTranscript);
      };

      recognitionRef.current.onerror = (event) => {
        console.error("Speech recognition error", event.error);
        if (event.error === 'not-allowed') {
          shouldBeRecordingRef.current = false;
          setIsRecording(false);
        }
      };

      recognitionRef.current.onend = () => {
        if (shouldBeRecordingRef.current) {
          try {
            recognitionRef.current.start();
          } catch(e) {}
        } else {
          setIsRecording(false);
        }
      };
    }
  }, []);

  const speakText = (text, autoResume = false) => {
    if (!voiceEnabled || !synthRef.current) return;
    
    synthRef.current.cancel();
    
    const utterance = new SpeechSynthesisUtterance(text);
    const voices = synthRef.current.getVoices();
    const englishVoice = voices.find(v => v.lang.includes('en-') && v.name.includes('Female')) || voices.find(v => v.lang.includes('en-'));
    if (englishVoice) utterance.voice = englishVoice;
    
    utterance.rate = 1.0;
    utterance.pitch = 1.0;

    utterance.onstart = () => setIsAiSpeaking(true);

    utterance.onend = () => {
      setIsAiSpeaking(false);
      if (autoResume && recognitionRef.current && !loading && !interview?.completed) {
        startRecording();
      }
    };

    synthRef.current.speak(utterance);
  };

  const repeatLastQuestion = () => {
    if (!interview) return;
    const aiMessages = interview.history.filter(m => m.role === 'ai');
    if (aiMessages.length > 0) {
      speakText(aiMessages[aiMessages.length - 1].content, false);
    }
  };

  useEffect(() => {
    const fetchInterview = async () => {
      try {
        const token = localStorage.getItem('token');
        const res = await axios.get(`http://localhost:5000/api/interview/${id}`, {
          headers: { Authorization: `Bearer ${token}` }
        });
        setInterview(res.data);
        
        if (res.data.completed) {
          setShowReport(true);
          return;
        }

        const history = res.data.history.filter(m => m.role !== 'system');
        if (history.length === 1 && voiceEnabled) {
          speakText(history[0].content, res.data.type === 'Verbal');
        }

      } catch (err) {
        console.error(err);
      }
    };
    fetchInterview();
    
    return () => {
      synthRef.current?.cancel();
    };
  }, [id, voiceEnabled]);

  useEffect(() => {
    if (interview?.type !== 'Verbal') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [interview?.history]);

  const startRecording = () => {
    if (!recognitionRef.current) {
      alert("Voice recognition is not supported in this browser. Try Chrome.");
      return;
    }
    
    if (isRecording) return; // Prevent clearing existing input if already recording

    synthRef.current?.cancel();
    setIsAiSpeaking(false);
    setInput('');
    finalTranscriptRef.current = '';
    transcriptRef.current = '';
    shouldBeRecordingRef.current = true;
    try {
      recognitionRef.current.start();
      setIsRecording(true);
    } catch (e) {}
  };

  const stopAndSubmit = () => {
    shouldBeRecordingRef.current = false;
    if (recognitionRef.current) {
      try { recognitionRef.current.stop(); } catch(e) {}
    }
    // Set loading true immediately to disable UI and prevent double clicks
    setLoading(true);
    setTimeout(() => handleSend(), 500);
  };

  const toggleRecording = () => {
    if (!recognitionRef.current) return;
    
    if (isRecording) {
      shouldBeRecordingRef.current = false;
      try { recognitionRef.current.stop(); } catch(e) {}
      setIsRecording(false);
    } else {
      startRecording();
    }
  };

  const handleSend = async () => {
    const currentInput = transcriptRef.current;
    
    if (!currentInput.trim() || interview?.completed) {
      setLoading(false);
      setIsRecording(false);
      return;
    }

    if (isRecording) {
      shouldBeRecordingRef.current = false;
      try { recognitionRef.current.stop(); } catch(e) {}
      setIsRecording(false);
    }

    setInput('');
    finalTranscriptRef.current = '';
    transcriptRef.current = '';
    setLoading(true);

    const newHistory = [...(interview.history || []), { role: 'user', content: currentInput.trim() }];
    setInterview(prev => ({ ...prev, history: newHistory }));

    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(`http://localhost:5000/api/interview/${id}/answer`, 
        { answer: currentInput.trim() },
        { headers: { Authorization: `Bearer ${token}` } }
      );
      setInterview(prev => ({ ...prev, history: res.data.history }));
      
      const aiResponse = res.data.nextQuestion;
      if (aiResponse) {
        speakText(aiResponse, interview.type === 'Verbal');
      }
      
    } catch (err) {
      alert('Failed to send answer');
    } finally {
      setLoading(false);
    }
  };

  const [elapsedTime, setElapsedTime] = useState(0);

  useEffect(() => {
    let timer;
    if (!interview?.completed && !ending) {
      timer = setInterval(() => {
        setElapsedTime(prev => prev + 1);
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [interview?.completed, ending]);

  const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = (seconds % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  };

  const endInterview = async () => {
    shouldBeRecordingRef.current = false;
    if (isRecording) {
      try { recognitionRef.current?.stop(); } catch(e) {}
    }
    synthRef.current?.cancel();
    setIsAiSpeaking(false);
    
    setEnding(true);
    try {
      const token = localStorage.getItem('token');
      const res = await axios.post(`http://localhost:5000/api/interview/${id}/end`, {}, {
        headers: { Authorization: `Bearer ${token}` }
      });
      setInterview(res.data);
      setShowReport(true);
    } catch (err) {
      alert('Failed to end interview');
    } finally {
      setEnding(false);
    }
  };

  if (!interview) return <div className="loading">Initializing Interview Engine...</div>;

  const displayHistory = interview.history.filter(m => m.role !== 'system');
  const isVerbal = interview.type === 'Verbal';
  const lastAiMessage = displayHistory.filter(m => m.role === 'ai').pop();

  return (
    <div className="interview-page">
      <header className="interview-header">
        <button className="back-btn" onClick={() => {
          synthRef.current?.cancel();
          navigate('/');
        }}><ArrowLeft size={20} /> Dashboard</button>
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <h2>{interview.role} Interview {isVerbal && "(Voice Only)"}</h2>
          {!interview.completed && (
            <div className="interview-timer" style={{ color: 'var(--text-muted)', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '0.5rem', marginTop: '4px' }}>
              <div style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981', animation: 'pulseMic 2s infinite' }}></div>
              Session Duration: {formatTime(elapsedTime)}
            </div>
          )}
        </div>
        
        <div className="interview-actions">
          {!interview.completed && (
            <button className="end-btn" onClick={endInterview} disabled={ending}>
              {ending ? <span className="loader-mini" style={{width: 16, height: 16, marginTop: 0}}></span> : <StopCircle size={18} />}
              {ending ? 'Generating...' : 'End Interview'}
            </button>
          )}
          
          <button 
            className="voice-toggle-btn" 
            onClick={() => {
              setVoiceEnabled(!voiceEnabled);
              if (voiceEnabled) {
                synthRef.current?.cancel();
                setIsAiSpeaking(false);
              }
            }}
            title={voiceEnabled ? "Mute AI Voice" : "Enable AI Voice"}
          >
            {voiceEnabled ? <Volume2 size={20} /> : <VolumeX size={20} />}
          </button>
        </div>
      </header>
      
      {isVerbal ? (
        <div className="verbal-ui-container">
          {lastAiMessage && (
            <div className="verbal-question-box">
              <h3 style={{ color: '#00c6ff', marginBottom: '0.5rem', fontWeight: 600 }}>Current Question:</h3>
              <p className="verbal-question-text">{lastAiMessage.content}</p>
            </div>
          )}
          
          <div className={`ai-orb ${isAiSpeaking ? 'speaking' : ''} ${loading ? 'thinking' : ''} ${isRecording ? 'listening' : ''}`}>
             {isAiSpeaking ? <Volume2 size={64} className="orb-icon" /> : 
              loading ? <Radio size={64} className="orb-icon pulse-fast" /> : 
              <Mic size={64} className="orb-icon" />}
          </div>
          
          <div className="verbal-status">
            <h3 className="verbal-status-text">
              {loading ? "AI is analyzing your answer..." : 
               isAiSpeaking ? "AI is speaking..." : 
               isRecording ? "Listening... (Tap Stop when done)" : 
               "Ready for your answer"}
            </h3>
            {isRecording && <p className="live-transcript">"{input}"</p>}
          </div>

          {!interview.completed && (
            <div className="verbal-controls-explicit">
              {!isRecording ? (
                <button 
                  className="verbal-action-btn start" 
                  onClick={startRecording}
                  disabled={loading || ending || isAiSpeaking}
                >
                  <Mic size={24} style={{marginRight: '8px'}} /> Start Answering
                </button>
              ) : (
                <button 
                  className="verbal-action-btn stop recording" 
                  onClick={stopAndSubmit}
                  disabled={loading || ending}
                >
                  <StopCircle size={24} style={{marginRight: '8px'}} /> Stop & Submit
                </button>
              )}
              
              <button 
                className="verbal-action-btn repeat"
                onClick={repeatLastQuestion}
                disabled={loading || ending || isRecording || isAiSpeaking}
              >
                <Volume2 size={24} style={{marginRight: '8px'}} /> Repeat Question
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="chat-container">
          <div className="chat-window">
            {displayHistory.map((msg, idx) => (
              <div key={idx} className={`message ${msg.role}`}>
                {msg.role === 'ai' && <div className="msg-label">Interviewer</div>}
                {msg.role === 'user' && <div className="msg-label">You</div>}
                {msg.role === 'feedback' && <div className="msg-label">AI Feedback</div>}
                <p>{msg.content}</p>
              </div>
            ))}
            {loading && (
              <div className="message ai typing">
                <div className="dot"></div><div className="dot"></div><div className="dot"></div>
              </div>
            )}
            <div ref={chatEndRef} />
          </div>

          {!interview.completed && (
            <div className="input-area">
              <button 
                className={`mic-btn ${isRecording ? 'recording' : ''}`} 
                onClick={toggleRecording}
                disabled={loading || ending}
                title={isRecording ? "Stop recording" : "Use microphone"}
              >
                {isRecording ? <MicOff size={20} /> : <Mic size={20} />}
              </button>
              <input 
                type="text" 
                value={input} 
                onChange={(e) => {
                  setInput(e.target.value);
                  transcriptRef.current = e.target.value;
                }} 
                placeholder={isRecording ? "Listening..." : "Type your answer here..."}
                onKeyPress={(e) => e.key === 'Enter' && handleSend()}
                disabled={loading || ending}
              />
              <button className="send-btn" onClick={handleSend} disabled={loading || ending || !input.trim()}>
                <Send size={20} />
              </button>
            </div>
          )}
        </div>
      )}

      {showReport && interview.completed && (
        <div className="modal-overlay">
          <div className="modal-content">
            <h2><Award size={32} style={{display: 'inline', verticalAlign: 'middle', marginRight: 10}} /> Interview Report</h2>
            <p style={{color: 'var(--text-muted)'}}>Role: {interview.role} ({interview.experienceLevel})</p>
            
            <div className="score-grid">
              <div className="score-box">
                <h4>Overall Score</h4>
                <div className="score" style={{color: '#00c6ff'}}>{interview.overallScore}%</div>
              </div>
              <div className="score-box">
                <h4>Technical</h4>
                <div className="score" style={{color: '#ff007a'}}>{interview.technicalScore}%</div>
              </div>
              <div className="score-box">
                <h4>Communication</h4>
                <div className="score" style={{color: '#00ffb3'}}>{interview.communicationScore}%</div>
              </div>
            </div>

            <div className="feedback-section">
              <h3>Summary</h3>
              <p>{interview.feedbackData?.summary}</p>
            </div>

            <div className="feedback-section" style={{display: 'flex', gap: '2rem'}}>
              <div style={{flex: 1}}>
                <h3>Strengths</h3>
                <div className="tags">
                  {interview.strengths?.map((s, i) => <span key={i} className="tag">{s}</span>)}
                </div>
              </div>
              <div style={{flex: 1}}>
                <h3>Weaknesses</h3>
                <div className="tags">
                  {interview.weaknesses?.map((w, i) => <span key={i} className="tag weakness">{w}</span>)}
                </div>
              </div>
            </div>

            <div className="feedback-section">
              <h3>Recommended Practice Areas</h3>
              <ul style={{color: '#e2e8f0', paddingLeft: 20}}>
                {interview.feedbackData?.recommendedPracticeAreas?.map((area, i) => (
                  <li key={i} style={{marginBottom: 5}}>{area}</li>
                ))}
              </ul>
            </div>

            <div className="feedback-section" style={{ borderTop: '1px solid var(--border-color)', paddingTop: '2rem', marginTop: '2rem' }}>
              <h3 style={{ borderBottom: 'none' }}>Detailed Interview Transcript</h3>
              <p style={{ color: 'var(--text-muted)', marginBottom: '1.5rem', fontSize: '0.9rem' }}>Review what you said and see specific areas for improvement for each answer.</p>
              
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {interview.history.filter(m => m.role !== 'system').map((msg, i) => {
                  if (msg.role === 'ai') {
                    return (
                      <div key={i} style={{ background: 'rgba(139, 92, 246, 0.05)', padding: '1rem', borderRadius: '12px', borderLeft: '4px solid #8b5cf6' }}>
                        <strong style={{ color: '#d8b4fe', display: 'block', marginBottom: '0.5rem' }}>AI Interviewer:</strong> 
                        {msg.content}
                      </div>
                    );
                  } else if (msg.role === 'user') {
                    return (
                      <div key={i} style={{ background: 'rgba(16, 185, 129, 0.05)', padding: '1rem', borderRadius: '12px', borderLeft: '4px solid #10b981', marginLeft: '2rem' }}>
                        <strong style={{ color: '#a7f3d0', display: 'block', marginBottom: '0.5rem' }}>Your Answer:</strong> 
                        {msg.content}
                      </div>
                    );
                  } else if (msg.role === 'feedback') {
                    return (
                      <div key={i} style={{ background: 'rgba(239, 68, 68, 0.05)', padding: '0.8rem 1rem', borderRadius: '8px', border: '1px solid rgba(239, 68, 68, 0.2)', marginLeft: '2rem', marginTop: '-0.5rem' }}>
                        <strong style={{ color: '#fca5a5', fontSize: '0.85rem', textTransform: 'uppercase', letterSpacing: '0.5px' }}>Instant Feedback:</strong> 
                        <span style={{ marginLeft: '0.5rem', fontSize: '0.95rem', color: '#f8fafc' }}>{msg.content}</span>
                      </div>
                    );
                  }
                  return null;
                })}
              </div>
            </div>

            <div style={{display: 'flex', gap: '1rem', marginTop: '2rem'}}>
              <button className="close-modal-btn" onClick={() => window.print()} style={{background: 'rgba(255,255,255,0.1)', border: '1px solid rgba(255,255,255,0.2)'}}>
                Save as PDF
              </button>
              <button className="close-modal-btn" onClick={() => navigate('/')} style={{marginTop: 0}}>
                Return to Dashboard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Interview;
