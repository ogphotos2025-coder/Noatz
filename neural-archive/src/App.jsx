import { useState, useEffect } from 'react'
import './App.css'
import FullCalendar from '@fullcalendar/react'
import dayGridPlugin from '@fullcalendar/daygrid'
import timeGridPlugin from '@fullcalendar/timegrid'
import interactionPlugin from '@fullcalendar/interaction'

import GoogleAuth from './components/GoogleAuth'
import { syncData } from './services/googleApi'
import { categorizeWithAI } from './services/aiService'

const OPENAI_KEY = import.meta.env.VITE_OPENAI_KEY;

function App() {
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState('');
  const [history, setHistory] = useState([]);
  const [events, setEvents] = useState([]);
  const [sheetId, setSheetId] = useState(null);

  useEffect(() => {
    loadHistory();
  }, []);

  const loadHistory = () => {
    const raw = localStorage.getItem('neuralHistoryV9') || '[]';
    const parsed = JSON.parse(raw);
    setHistory(parsed);

    // Parse events for FullCalendar
    const calendarEvents = parsed
      .filter(item => item.category === 'Event' && item.action_date)
      .map(item => ({
        title: item.summary,
        start: item.action_time ? `${item.action_date}T${item.action_time}` : item.action_date,
        // Add rudimentary end time (1 hour duration) for better visualization
        end: item.action_time ? new Date(new Date(`${item.action_date}T${item.action_time}`).getTime() + 60 * 60 * 1000).toISOString() : undefined,
        backgroundColor: '#00ff88',
        borderColor: '#00ff88'
      }));
    setEvents(calendarEvents);
  };

  const saveToLocal = (data) => {
    const currentHistory = JSON.parse(localStorage.getItem('neuralHistoryV9') || '[]');
    currentHistory.unshift(data);
    const newHistory = currentHistory.slice(0, 50); // Keep more history for calendar
    localStorage.setItem('neuralHistoryV9', JSON.stringify(newHistory));
    loadHistory(); // Refresh state
  };

  const handleInput = async () => {
    const rawText = input.trim();
    if (!rawText) return;

    let notes = [];
    if (rawText.includes('\n-') || rawText.startsWith('-')) {
      notes = rawText.split('\n-').map(n => n.replace(/^-/, '').trim()).filter(n => n);
    } else {
      notes = [rawText];
    }

    setInput(''); // Clear input
    for (let note of notes) {
      await processThought(note);
    }
  };

  const processThought = async (content) => {
    setLoading(true);
    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setStatus(`Processing: "${content.substring(0, 20)}..."`);

    let data;

    // 1. Try AI Processing
    try {
      data = await categorizeWithAI(content);
    } catch (aiError) {
      console.warn("AI Processing Failed, using fallback", aiError);

      const errorMessage = aiError.message;
      let errorIndicator = "AI Failed";
      if (errorMessage === "RATE_LIMIT_EXCEEDED") errorIndicator = "Rate Limited";
      if (errorMessage === "INVALID_API_KEY") errorIndicator = "Invalid Key";
      if (errorMessage === "API_KEY_MISSING") errorIndicator = "Missing Key";

      // Smart Fallback (Local Intelligence)
      const localData = localCategorize(content);
      data = {
        ...localData,
        source: `FALLBACK (${errorIndicator})`
      };
    }

    // Ensure metadata is attached
    data.verbatim = content;
    data.timestamp = timestamp;

    // 2. Transmit to Google
    try {
      const id = await syncData(data);
      if (id) setSheetId(id);

      const isFallback = data.source.includes("FALLBACK");
      if (isFallback) {
        setStatus(`⚠️ Synced (${data.category}) [${data.source}]`);
      } else {
        setStatus(`✅ Synced (${data.category}) [AI Mode]`);
      }

    } catch (googleError) {
      console.error("Google Sync Failed", googleError);
      setStatus(`⚠️ Saved Locally Only (Google Sync Error)`);
    }

    saveToLocal(data);
    setLoading(false);
  };

  // Basic heuristic engine for offline use
  const localCategorize = (text) => {
    const lower = text.toLowerCase();
    const now = new Date();

    // Determine GLOBAL Priority
    let priority = "Medium";
    if (lower.match(/\b(urgent|asap|now|important|emergency|deadline|high priority)\b/) || text.includes('!')) {
      priority = "High";
    } else if (lower.match(/\b(maybe|later|someday|low priority|whenever|if possible)\b/)) {
      priority = "Low";
    }

    // 1. Grocery Detection (food/cleaning/supplies)
    if (lower.match(/\b(buy|get|need|pick up|add to list|order)\b/) &&
      lower.match(/\b(milk|eggs|bread|fruit|food|groceries|water|soda|chips|meat|veg|soap|shampoo|paper towels)\b/)) {
      return { category: "Grocery", summary: text, priority };
    }

    // 2. Contact Detection (emails, phones, usernames)
    if (lower.includes('@') || lower.match(/\b\d{3}[-.]?\d{3}[-.]?\d{4}\b/) || lower.match(/\b(call|email|text|message|contact)\b/)) {
      return { category: "Contact", summary: text, priority };
    }

    // 3. Event Detection (time, date, meeting-related keywords)
    const timeMatch = lower.match(/(\d{1,2}:\d{2}|\d{1,2}(?::\d{2})?\s?(am|pm))/);
    const dateMatch = lower.match(/\b(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|wed|thu|fri|sat|sun)\b/);
    const eventKeywords = lower.match(/\b(meet|meeting|lunch|dinner|breakfast|party|appointment|doctor|dentist|schedule|zoom|call|interview)\b/);

    if (timeMatch || dateMatch || eventKeywords) {
      let action_date = now.toISOString().split('T')[0];
      let action_time = "";

      if (dateMatch) {
        const d = new Date(now);
        const day = dateMatch[0].substring(0, 3); // handle both "monday" and "mon"

        if (day === 'tom') {
          d.setDate(d.getDate() + 1);
        } else if (day !== 'tod') {
          const days = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
          const targetIdx = days.indexOf(day);
          const currentIdx = d.getDay();
          let diff = targetIdx - currentIdx;
          if (diff <= 0) diff += 7;
          d.setDate(d.getDate() + diff);
        }
        action_date = d.toLocaleDateString('en-CA');
      }

      if (timeMatch) {
        let [t, period] = timeMatch[0].split(/\s/);
        if (!period && t.includes('pm')) period = 'pm';
        if (!period && t.includes('am')) period = 'am';
        t = t.replace(/[a-z]/g, '');

        let [h, m] = t.split(':');
        if (!m) m = '00';
        h = parseInt(h);

        if (period === 'pm' && h < 12) h += 12;
        if (period === 'am' && h === 12) h = 0;

        action_time = `${h.toString().padStart(2, '0')}:${m}`;
      }

      return { category: "Event", summary: text, priority, action_date, action_time };
    }

    // 4. Work Detection
    if (lower.match(/\b(bug|debug|fix|code|client|project|deadline|report|slide|deck|presentation|meeting notes|jira|pr|merge|deploy|production|prod|dev|staging)\b/)) {
      return { category: "Work", summary: text, priority };
    }

    // 5. Financial Detection
    if (lower.match(/\b(pay|bill|cost|price|budget|expense|invoice|\$|usd|owe|paid|wallet|bank|credit)\b/)) {
      return { category: "Financial", summary: text, priority };
    }

    // 6. Health Detection
    if (lower.match(/\b(gym|workout|run|jog|exercise|doctor|dentist|meditation|sleep|pill|vitamin|pain|ache|sick|gym)\b/)) {
      return { category: "Health", summary: text, priority };
    }

    // 7. Idea Detection
    if (lower.match(/\b(idea|concept|app|startup|feature|remember to|maybe|what if|thought)\b/)) {
      return { category: "Idea", summary: text, priority };
    }

    // 8. Journal Detection (Long text or emotional content)
    if (text.split(' ').length > 15 || lower.match(/\b(feel|felt|think|thought|wonder|dream|sad|happy|angry|grateful|amazing|terrible)\b/)) {
      return { category: "Journal", summary: text, priority };
    }

    // Default to Task
    return {
      category: "Task",
      summary: text,
      action_date: now.toLocaleDateString('en-CA'),
      priority: priority
    };
  };

  const handleKeyDown = (e) => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      handleInput();
    }
  };

  const linkify = (text) => {
    if (!text) return '';
    // This is a simple parser. In a real app we might use a library like linkify-react
    const emailRegex = /([a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,6})/g;
    const phoneRegex = /(\b\d{3}[-.]?\d{3}[-.]?\d{4}\b)/g;

    const parts = text.split(/(\s+)/);
    return parts.map((part, i) => {
      if (emailRegex.test(part)) return <a key={i} href={`mailto:${part}`}>{part}</a>;
      if (phoneRegex.test(part)) return <a key={i} href={`tel:${part}`}>{part}</a>;
      return part;
    });
  };

  return (
    <div className="app-container">
      <div className="brain-card">
        <div className="brain-glow"></div>
        <h2 style={{ margin: 0, fontWeight: 300, letterSpacing: '3px' }}>NEURAL ARCHIVE</h2>
        <p style={{ opacity: 0.5, fontSize: '0.8rem', marginBottom: '25px' }}>Active Intelligent Note Organizer</p>

        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Use - for multiple notes&#10;Press Cmd+Enter to fire..."
          autoFocus
        />

        <div className="button-group">
          <button
            className="primary-btn"
            onClick={handleInput}
            disabled={loading}
          >
            {loading ? 'Processing...' : 'Fire Synapse'}
          </button>

          <button
            className="review-btn"
            onClick={() => window.open(sheetId ? `https://docs.google.com/spreadsheets/d/${sheetId}` : 'https://docs.google.com/spreadsheets', '_blank')}
          >
            Review Sheet
          </button>

          <GoogleAuth />
        </div>
        <div id="status">{status}</div>
      </div>

      {/* Calendar View */}
      <div className="brain-card" style={{ padding: '20px' }}>
        <FullCalendar
          plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
          initialView="dayGridMonth"
          headerToolbar={{
            left: 'prev,next today',
            center: 'title',
            right: 'dayGridMonth,timeGridWeek'
          }}
          height="auto"
          events={events}
          eventClick={(info) => alert(`Event: ${info.event.title}`)}
        />
      </div>

      <div className="history">
        <p style={{ fontSize: '0.7rem', opacity: 0.4, letterSpacing: '1px', marginBottom: '10px' }}>RECENT NEURAL ACTIVITY</p>
        {history.map((item, idx) => (
          <div key={idx} className="history-item">
            <div style={{ textAlign: 'left', flex: 1 }}>
              <div style={{ fontSize: '0.85rem' }}>{linkify(item.summary)}</div>
              <div style={{ fontSize: '0.6rem', opacity: 0.4 }}>
                {item.timestamp} | {item.action_date || ''}
                <span style={{ marginLeft: '10px', fontStyle: 'italic', color: item.source?.includes('API') ? '#00ff88' : '#ff9d00' }}>
                  ({item.source})
                </span>
              </div>
            </div>
            <div style={{ display: 'flex', gap: '5px', alignItems: 'center' }}>
              <span className="tag" style={{
                borderColor: getCategoryColor(item.category),
                color: getCategoryColor(item.category)
              }}>
                {item.category}
              </span>
              {item.priority === 'High' && (
                <span className="tag" style={{
                  borderColor: '#ff0055',
                  color: '#ff0055',
                  fontSize: '0.6rem'
                }}>
                  URGENT
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function getCategoryColor(cat) {
  const colors = {
    'Grocery': '#ff9d00',
    'Contact': '#d600ff',
    'Event': '#00ff88',
    'Work': '#00d2ff',
    'Financial': '#ff4d4d',
    'Health': '#00ffd2',
    'Idea': '#ffff00',
    'Journal': '#ffffff',
    'Translation': '#ff00d6',
    'Task': '#00d2ff'
  };
  return colors[cat] || '#00d2ff';
}

export default App
