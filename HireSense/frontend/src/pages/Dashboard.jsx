import { useContext, useEffect, useState } from 'react';
import { AuthContext } from '../context/AuthContext';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import { PlayCircle, History, LogOut, Mic, Upload, FileText, BarChart2 } from 'lucide-react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';

const Dashboard = () => {
  const { user, logout } = useContext(AuthContext);
  const navigate = useNavigate();
  const [history, setHistory] = useState([]);
  const [resume, setResume] = useState(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    const fetchHistory = async () => {
      try {
        const token = localStorage.getItem('token');
        const res = await axios.get('http://localhost:5000/api/interview/history', {
          headers: { Authorization: `Bearer ${token}` }
        });
        setHistory(res.data);
      } catch (err) {
        console.error(err);
      }
    };
    if (user) fetchHistory();
  }, [user]);

  const handleFileChange = (e) => {
    if (e.target.files && e.target.files[0]) {
      setResume(e.target.files[0]);
    }
  };

  const startInterview = async (type = 'Mixed') => {
    setStarting(true);
    try {
      const token = localStorage.getItem('token');
      const formData = new FormData();
      formData.append('role', user.role);
      formData.append('experienceLevel', user.experienceLevel);
      formData.append('type', type);
      if (resume) {
        formData.append('resume', resume);
      }

      const res = await axios.post('http://localhost:5000/api/interview/start', formData, {
        headers: { 
          Authorization: `Bearer ${token}`
        }
      });
      navigate(`/interview/${res.data._id}`);
    } catch (err) {
      alert('Failed to start interview');
      setStarting(false);
    }
  };

  const completedInterviews = history.filter(i => i.completed);
  const chartData = completedInterviews.map((i, index) => ({
    name: `Attempt ${index + 1}`,
    score: i.overallScore || 0,
    technical: i.technicalScore || 0,
    communication: i.communicationScore || 0
  })).reverse();

  return (
    <div className="dashboard-layout">
      <aside className="sidebar">
        <div className="sidebar-brand">
          <div className="logo-icon">H</div>
          <h2>HireSense</h2>
        </div>
        <nav>
          <button className="nav-item active" onClick={() => window.scrollTo(0,0)}><PlayCircle size={20} /> Dashboard</button>
          <button className="nav-item" onClick={() => document.querySelector('.analytics-section')?.scrollIntoView({behavior: 'smooth'})}><BarChart2 size={20} /> Analytics</button>
          <button className="nav-item" onClick={() => document.querySelector('.recent-history')?.scrollIntoView({behavior: 'smooth'})}><History size={20} /> Past Interviews</button>
        </nav>
        <button className="logout-btn" onClick={logout}><LogOut size={20} /> Logout</button>
      </aside>

      <main className="dashboard-content">
        <header className="dashboard-header">
          <div className="user-greeting">
            <h1>Welcome back, {user?.name?.split(' ')[0]} 👋</h1>
            <p>Target Role: {user?.experienceLevel} {user?.role}</p>
          </div>
          <div className="resume-upload-wrapper">
            <input type="file" id="resume-upload" accept=".pdf" onChange={handleFileChange} hidden />
            <label htmlFor="resume-upload" className="resume-btn">
              {resume ? <FileText size={18} /> : <Upload size={18} />}
              {resume ? resume.name : "Upload Resume (PDF)"}
            </label>
          </div>
        </header>

        <section className="cards">
          <div className="card start-card text-interview" onClick={() => !starting && startInterview('Mixed')}>
            <div className="card-icon-wrapper"><FileText size={32} /></div>
            <div>
              <h3>Text Interview</h3>
              <p>Practice with chat-based technical and HR rounds.</p>
            </div>
            {starting && <span className="loader-mini"></span>}
          </div>
          <div className="card start-card verbal-interview" onClick={() => !starting && startInterview('Verbal')}>
            <div className="card-icon-wrapper"><Mic size={32} /></div>
            <div>
              <h3>Verbal Interview</h3>
              <p>Real-time voice simulation with AI.</p>
            </div>
            {starting && <span className="loader-mini"></span>}
          </div>
          <div className="card stat-card">
            <div className="stat-value">{completedInterviews.length}</div>
            <p>Interviews Completed</p>
          </div>
        </section>

        {chartData.length > 0 && (
          <section className="analytics-section">
            <h3>Performance Trend</h3>
            <div className="chart-container">
              <ResponsiveContainer width="100%" height={300}>
                <LineChart data={chartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.1)" />
                  <XAxis dataKey="name" stroke="#a0a0b0" />
                  <YAxis stroke="#a0a0b0" />
                  <Tooltip contentStyle={{ backgroundColor: '#1e1e2d', border: 'none', borderRadius: '8px', color: '#fff' }} />
                  <Line type="monotone" dataKey="score" name="Overall" stroke="#00c6ff" strokeWidth={3} dot={{r: 5}} />
                  <Line type="monotone" dataKey="technical" name="Technical" stroke="#ff007a" strokeWidth={2} />
                  <Line type="monotone" dataKey="communication" name="Communication" stroke="#00ffb3" strokeWidth={2} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </section>
        )}

        <section className="recent-history">
          <h3>Past Interviews</h3>
          <div className="history-list">
            {history.length === 0 ? <p className="no-data">No past interviews yet. Start one above!</p> : 
              history.map(interview => (
                <div key={interview._id} className="history-item">
                  <div className="history-info">
                    <span className="history-date">{new Date(interview.createdAt).toLocaleDateString()}</span>
                    <span className="history-role">{interview.role} ({interview.type})</span>
                    {interview.completed && <span className="history-score">Score: {interview.overallScore}%</span>}
                  </div>
                  <button className="view-btn" onClick={() => navigate(`/interview/${interview._id}`)}>
                    {interview.completed ? 'View Report' : 'Resume'}
                  </button>
                </div>
              ))
            }
          </div>
        </section>
      </main>
    </div>
  );
};

export default Dashboard;

