// src/App.js
import React, { useState, useEffect, useRef, useCallback } from 'react';
import CryptoJS from 'crypto-js';
import './App.css';

const GROQ_API_KEY = process.env.REACT_APP_GROQ_API_KEY || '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'; // Fallback for testing
const GROQ_API_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = 'llama-3.3-70b-versatile'; // Valid model; if issues, try 'llama3-8b-8192' for faster tests

function debounce(func, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => func(...args), delay);
  };
}

function App() {
  const [notes, setNotes] = useState([]);
  const [currentNoteId, setCurrentNoteId] = useState(null);
  const [searchTerm, setSearchTerm] = useState('');
  const [passwordPrompt, setPasswordPrompt] = useState({ show: false, noteId: null, action: '' });
  const [tempPassword, setTempPassword] = useState('');
  const editorRef = useRef(null);

  useEffect(() => {
    const storedNotes = localStorage.getItem('notes');
    if (storedNotes) {
      setNotes(JSON.parse(storedNotes));
    } else {
      // Initialize with a default note if none exist
      createNote();
    }
  }, []);

  useEffect(() => {
    localStorage.setItem('notes', JSON.stringify(notes));
  }, [notes]);

  const currentNote = notes.find(note => note.id === currentNoteId);

  useEffect(() => {
    if (editorRef.current && currentNote) {
      const currentContent = editorRef.current.innerHTML;
      if (currentContent !== currentNote.content) {
        editorRef.current.innerHTML = currentNote.content || '';
      }
      editorRef.current.focus();
    }
  }, [currentNoteId, currentNote?.content]);

  const createNote = () => {
    const newNote = {
      id: Date.now(),
      title: 'New Note',
      content: '',
      pinned: false,
      tags: [],
      summary: '',
      encrypted: false,
      password: null,
      encryptedContent: null
    };
    setNotes(prevNotes => [...prevNotes, newNote]);
    setCurrentNoteId(newNote.id);
  };

  const deleteNote = (id) => {
    setNotes(prevNotes => prevNotes.filter(note => note.id !== id));
    if (currentNoteId === id) setCurrentNoteId(null);
  };

  const togglePin = (id) => {
    setNotes(prevNotes => prevNotes.map(note => note.id === id ? { ...note, pinned: !note.pinned } : note));
  };

  const selectNote = (id) => {
    if (editorRef.current && currentNoteId) {
      updateNote('content', editorRef.current.innerHTML);
    }
    const note = notes.find(n => n.id === id);
    if (note && note.encrypted) {
      setPasswordPrompt({ show: true, noteId: id, action: 'decrypt' });
    } else {
      setCurrentNoteId(id);
    }
  };

  const handlePasswordSubmit = () => {
    const note = notes.find(n => n.id === passwordPrompt.noteId);
    if (note) {
      if (passwordPrompt.action === 'encrypt') {
        const currentContent = editorRef.current ? editorRef.current.innerHTML : note.content;
        const encryptedContent = CryptoJS.AES.encrypt(currentContent, tempPassword).toString();
        setNotes(prevNotes => prevNotes.map(n => n.id === note.id ? { ...n, encrypted: true, password: tempPassword, encryptedContent, content: '' } : n));
      } else if (passwordPrompt.action === 'decrypt') {
        try {
          const decrypted = CryptoJS.AES.decrypt(note.encryptedContent, tempPassword).toString(CryptoJS.enc.Utf8);
          setNotes(prevNotes => prevNotes.map(n => n.id === note.id ? { ...n, content: decrypted } : n));
          setCurrentNoteId(note.id);
        } catch (e) {
          alert('Incorrect password');
        }
      } else if (passwordPrompt.action === 'removeEncrypt') {
        if (tempPassword === note.password) {
          setNotes(prevNotes => prevNotes.map(n => n.id === note.id ? { ...n, encrypted: false, password: null, encryptedContent: null } : n));
        } else {
          alert('Incorrect password');
        }
      }
    }
    setPasswordPrompt({ show: false, noteId: null, action: '' });
    setTempPassword('');
  };

  const encryptNote = (id) => {
    if (editorRef.current) {
      updateNote('content', editorRef.current.innerHTML);
    }
    setPasswordPrompt({ show: true, noteId: id, action: 'encrypt' });
  };

  const removeEncryption = (id) => {
    setPasswordPrompt({ show: true, noteId: id, action: 'removeEncrypt' });
  };

  const filteredNotes = notes
    .filter(note => note.title.toLowerCase().includes(searchTerm.toLowerCase()) || 
      (note.content && note.content.toLowerCase().includes(searchTerm.toLowerCase())))
    .sort((a, b) => b.pinned - a.pinned);

  const updateNote = (field, value) => {
    setNotes(prevNotes => prevNotes.map(note => note.id === currentNoteId ? { ...note, [field]: value } : note));
  };

  const debouncedUpdate = useCallback(debounce((content) => {
    if (editorRef.current && currentNoteId) {
      updateNote('content', content);
    }
  }, 300), [currentNoteId]);

  const handleInput = () => {
    if (editorRef.current) {
      debouncedUpdate(editorRef.current.innerHTML);
    }
  };

  // FIXED: Enhanced callAI with better error handling to prevent TypeError and show user-friendly messages
  const callAI = async (prompt, systemPrompt = '') => {
    // Debug logs for troubleshooting
    console.log('Calling Groq API...');
    console.log('API Key prefix:', GROQ_API_KEY ? GROQ_API_KEY.substring(0, 10) + '...' : 'MISSING - This causes 400!');
    console.log('Prompt:', prompt);
    if (!prompt || prompt.trim() === '') {
      alert('Error: Empty prompt sent to AI. Add some text to your note first.');
      return null;
    }
    try {
      const response = await fetch(GROQ_API_URL, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${GROQ_API_KEY}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: MODEL,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: prompt }
          ],
          n: 1  // Explicitly set to 1 (required to avoid 400)
        })
      });
      console.log('Response status:', response.status);
      if (!response.ok) {
        const errorData = await response.json();
        console.error('Full API Error:', errorData);
        const errorMsg = errorData.error?.message || 'Unknown 400 error';
        alert(`Groq API Error (${response.status}): ${errorMsg}. Check your API key or try regenerating it at console.groq.com.`);
        return null;
      }
      const data = await response.json();
      console.log('Success Response:', data);
      // FIXED: Safe access to prevent TypeError if choices is undefined
      if (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) {
        return data.choices[0].message.content;
      } else {
        console.error('Unexpected response structure:', data);
        alert('Unexpected API response. Check console for details.');
        return null;
      }
    } catch (error) {
      console.error('Network/Fetch Error:', error);
      alert('Network error connecting to Groq. Check internet or API key.');
      return null;
    }
  };

  const generateSummary = async () => {
  if (!editorRef.current || !editorRef.current.textContent.trim()) {
    alert('Add some text to your note first for summarization.');
    return;
  }
  const text = editorRef.current.textContent;
  const prompt = `Summarize this note in 1-2 lines. Output ONLY a valid JSON object in this exact format: {"summary": "your summary here"} \nText: ${text}`;
  const result = await callAI(prompt);
  if (result) {
    try {
      const data = JSON.parse(result);
      if (data.summary && typeof data.summary === 'string') {
        updateNote('summary', data.summary);
        alert('Summary generated successfully!');
      } else {
        throw new Error('Invalid summary structure in response');
      }
    } catch (e) {
      console.error('Summary parsing error:', e);
      alert('Failed to parse summary. Ensure the AI returned valid JSON. Response: ' + result);
    }
  }
};

const suggestTags = async () => {
  if (!editorRef.current || !editorRef.current.textContent.trim()) {
    alert('Add some text to your note first for tag suggestions.');
    return;
  }
  const text = editorRef.current.textContent;
  const prompt = `Suggest 3-5 tags for this note based on its content. Output ONLY a valid JSON array in this exact format: ["tag1", "tag2", "tag3"] \nText: ${text}`;
  const result = await callAI(prompt);
  if (result) {
    try {
      const tags = JSON.parse(result);
      if (Array.isArray(tags)) {
        updateNote('tags', tags);
        alert('Tags suggested successfully!');
      } else {
        throw new Error('Invalid tags array in response');
      }
    } catch (e) {
      console.error('Tag parsing error:', e);
      alert('Failed to parse tags. Ensure the AI returned valid JSON. Response: ' + result);
    }
  }
};

const highlightGlossary = async () => {
  if (!editorRef.current || !editorRef.current.textContent.trim()) {
    alert('Add some text to your note first for glossary highlighting.');
    return;
  }
  const html = editorRef.current.innerHTML;
  const text = editorRef.current.textContent;
  const prompt = `Identify 3-5 key terms in this text and provide short definitions. Output ONLY a valid JSON object in this exact format: {"terms": [{"term": "term1", "definition": "def1"}, {"term": "term2", "definition": "def2"}]} \nText: ${text}`;
  const result = await callAI(prompt);
  if (result) {
    try {
      const data = JSON.parse(result);
      if (data.terms && Array.isArray(data.terms)) {
        let newContent = html;
        data.terms.forEach(({ term, definition }) => {
          const regex = new RegExp(`\\b${term}\\b`, 'gi');
          newContent = newContent.replace(regex, `<span class="glossary" title="${definition.replace(/"/g, '&quot;')}">${term}</span>`);
        });
        if (editorRef.current) {
          editorRef.current.innerHTML = newContent;
          updateNote('content', newContent);
        }
        alert('Glossary highlighted successfully!');
      } else {
        throw new Error('Invalid terms structure in response');
      }
    } catch (e) {
      console.error('Glossary parsing error:', e);
      alert('Failed to parse glossary. Ensure the AI returned valid JSON. Response: ' + result);
    }
  }
};

const checkGrammar = async () => {
  if (!editorRef.current || !editorRef.current.textContent.trim()) {
    alert('Add some text to your note first for grammar check.');
    return;
  }
  const html = editorRef.current.innerHTML;
  const text = editorRef.current.textContent;
  const prompt = `Check grammar in this text and return errors. Output ONLY a valid JSON object in this exact format: {"errors": [{"start": 0, "end": 5, "suggestion": "sugg1"}, {"start": 6, "end": 10, "suggestion": "sugg2"}]} \nText: ${text}`;
  const result = await callAI(prompt);
  if (result) {
    try {
      const data = JSON.parse(result);
      if (data.errors && Array.isArray(data.errors)) {
        let newContent = html;
        data.errors.sort((a, b) => b.start - a.start);
        data.errors.forEach(({ start, end, suggestion }) => {
          const plainText = editorRef.current.textContent;
          const markedText = plainText.slice(0, start) + `<span class="error" title="${suggestion.replace(/"/g, '&quot;')}">` + plainText.slice(start, end) + `</span>` + plainText.slice(end);
          editorRef.current.innerHTML = markedText; // Reset to marked plain text
        });
        updateNote('content', editorRef.current.innerHTML);
        alert('Grammar check completed!');
      } else {
        throw new Error('Invalid errors structure in response');
      }
    } catch (e) {
      console.error('Grammar parsing error:', e);
      alert('Failed to parse grammar results. Ensure the AI returned valid JSON. Response: ' + result);
    }
  }
};

  return (
    <div className="app">
      <div className="sidebar">
        <input 
          type="text" 
          placeholder="Search notes..." 
          value={searchTerm} 
          onChange={(e) => setSearchTerm(e.target.value)} 
        />
        <button onClick={createNote}>New Note</button>
        <ul>
          {filteredNotes.map(note => (
            <li 
              key={note.id} 
              onClick={() => selectNote(note.id)}
              className={note.id === currentNoteId ? 'selected' : ''}
            >
              {note.pinned && <span className="pin">📌</span>}
              {note.title}
              {note.encrypted && ' 🔒'}
            </li>
          ))}
        </ul>
      </div>
      {/* {currentNote && (
        <div className="editor">
          <input 
            type="text" 
            value={currentNote.title} 
            onChange={(e) => updateNote('title', e.target.value)} 
            placeholder="Title" 
          />
          <Toolbar />
          <div 
            className="content" 
            contentEditable 
            ref={editorRef}
            dir="ltr"
            onInput={handleInput}
            onBlur={() => {
              if (editorRef.current && currentNoteId) {
                updateNote('content', editorRef.current.innerHTML);
              }
            }}
          />
          <div className="ai-features">
            <button onClick={generateSummary}>Generate Summary</button>
            {currentNote.summary && <p>Summary: {currentNote.summary}</p>}
            <button onClick={suggestTags}>Suggest Tags</button>
            {currentNote.tags.length > 0 && <p>Tags: {currentNote.tags.join(', ')}</p>}
            <button onClick={highlightGlossary}>Highlight Glossary</button>
            <button onClick={checkGrammar}>Check Grammar</button>
          </div>
          <button onClick={() => togglePin(currentNote.id)}>{currentNote.pinned ? 'Unpin' : 'Pin'}</button>
          <button onClick={() => deleteNote(currentNote.id)}>Delete</button>
          {!currentNote.encrypted ? (
            <button onClick={() => encryptNote(currentNote.id)}>Encrypt</button>
          ) : (
            <button onClick={() => removeEncryption(currentNote.id)}>Remove Encryption</button>
          )}
        </div>
      )} */}
      {currentNote && (
  <div className="editor">
    <input 
      type="text" 
      value={currentNote.title} 
      onChange={(e) => updateNote('title', e.target.value)} 
      placeholder="Title" 
    />
    <Toolbar />
    <div 
      className="content" 
      contentEditable 
      ref={editorRef}
      dir="ltr"
      onInput={handleInput}
      onBlur={() => {
        if (editorRef.current && currentNoteId) {
          updateNote('content', editorRef.current.innerHTML);
        }
      }}
    />
    <div className="ai-features">
      <button onClick={generateSummary}>Generate Summary</button>
      {currentNote.summary && <p>Summary: {currentNote.summary}</p>}
      <button onClick={suggestTags}>Suggest Tags</button>
      {currentNote.tags.length > 0 && <p>Tags: {currentNote.tags.join(', ')}</p>}
      <button onClick={highlightGlossary}>Highlight Glossary</button>
      <button onClick={checkGrammar}>Check Grammar</button>
    </div>
    <div className="editor-actions">
      <button className="pin-btn" onClick={() => togglePin(currentNote.id)}>{currentNote.pinned ? 'Unpin' : 'Pin'}</button>
      <button className="delete-btn" onClick={() => deleteNote(currentNote.id)}>Delete</button>
      {!currentNote.encrypted ? (
        <button className="encrypt-btn" onClick={() => encryptNote(currentNote.id)}>Encrypt</button>
      ) : (
        <button className="remove-encrypt-btn" onClick={() => removeEncryption(currentNote.id)}>Remove Encryption</button>
      )}
    </div>
  </div>
)}
      {passwordPrompt.show && (
        <div className="password-modal">
          <input 
            type="password" 
            value={tempPassword} 
            onChange={(e) => setTempPassword(e.target.value)} 
            placeholder="Enter password" 
          />
          <button onClick={handlePasswordSubmit}>Submit</button>
        </div>
      )}
    </div>
  );
}

function Toolbar() {
  const formats = [
    { cmd: 'bold', icon: 'B' },
    { cmd: 'italic', icon: 'I' },
    { cmd: 'underline', icon: 'U' },
    { cmd: 'justifyLeft', icon: '←' },
    { cmd: 'justifyCenter', icon: '↔' },
    { cmd: 'justifyRight', icon: '→' },
  ];

  const handleFormat = (cmd, value = null) => {
    document.execCommand(cmd, false, value);
  };

  return (
    <div className="toolbar">
      {formats.map(({ cmd, icon }) => (
        <button key={cmd} onClick={() => handleFormat(cmd)}>{icon}</button>
      ))}
      <select onChange={(e) => handleFormat('fontSize', e.target.value)}>
        <option value="">Font Size</option>
        {[1,2,3,4,5,6,7].map(size => <option key={size} value={size}>{size}</option>)}
      </select>
    </div>
  );
}

export default App;