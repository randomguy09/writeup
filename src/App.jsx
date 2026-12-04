import React, { useState, useEffect, useRef } from 'react';
import DOMPurify from 'dompurify';
import { api, getOwnerId } from './api.js';
import {
  Flag,
  Archive,
  Plus,
  Search,
  X,
  FolderOpen,
  Pencil,
  Trash2,
  Bold,
  Italic,
  Code,
  List,
  Stamp,
  ChevronLeft,
} from 'lucide-react';

const sanitize = (html) => DOMPurify.sanitize(html || '');

// Folder-tab color per category — the hue itself is the taxonomy, not decoration.
const CATEGORY_META = {
  pwn: { hex: '#8B3A3A', name: 'Pwn', full: 'Pwn — binary exploitation' },
  web: { hex: '#3A5F6B', name: 'Web', full: 'Web exploitation' },
  crypto: { hex: '#5B4B7A', name: 'Crypto', full: 'Cryptography' },
  forensics: { hex: '#6B6B45', name: 'Forensics', full: 'Forensics' },
  rev: { hex: '#7A5230', name: 'Rev', full: 'Reverse engineering' },
  osint: { hex: '#3A6B4F', name: 'OSINT', full: 'Open-source intelligence' },
};

const DIFFICULTIES = ['Textbook', 'Easy', 'Medium', 'Hard'];

const EMPTY_REPORT_TEXT = 'Begin the report. What was the vulnerability, and how did you trigger it?';
const EMPTY_REPORT_HTML = `<p class="text-pencil italic mb-4">${EMPTY_REPORT_TEXT}</p>`;

// Deterministic "hand-stamped" tilt so the mark doesn't jump around on re-render.
const stampTilt = (id) => ((id * 37) % 7) - 3;

export default function App() {
  const [user, setUser] = useState(null);
  const [currentView, setCurrentView] = useState('dashboard'); // 'dashboard' | 'editor' | 'view'
  const [writeups, setWriteups] = useState([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [notification, setNotification] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const confirmTimerRef = useRef(null);

  // Editor state
  const [currentId, setCurrentId] = useState(null);
  const [formData, setFormData] = useState({
    ctf: '',
    challenge: '',
    category: 'web',
    difficulty: 'Easy',
    summary: '',
  });
  const editorRef = useRef(null);

  // View state
  const [viewingWriteup, setViewingWriteup] = useState(null);

  useEffect(() => {
    setUser({ uid: getOwnerId() });
  }, []);

  const loadWriteups = async () => {
    try {
      const data = await api.list();
      setWriteups(data);
    } catch (error) {
      console.error('Load error:', error);
      showNotification("Couldn't load the archive. Check your connection and refresh.", 'error');
    }
  };

  useEffect(() => {
    if (!user) return;
    loadWriteups();
  }, [user]);

  useEffect(() => () => clearTimeout(confirmTimerRef.current), []);

  const showNotification = (msg, type = 'success') => {
    setNotification({ msg, type });
    setTimeout(() => setNotification(null), 3000);
  };

  const resetEditor = () => {
    setCurrentId(null);
    setFormData({ ctf: '', challenge: '', category: 'web', difficulty: 'Easy', summary: '' });
    if (editorRef.current) {
      editorRef.current.innerHTML = EMPTY_REPORT_HTML;
    }
  };

  const handleCreateNew = () => {
    resetEditor();
    setCurrentView('editor');
    // The editor div may not be mounted yet on first render of this view.
    setTimeout(resetEditor, 50);
  };

  const handleEdit = (writeup) => {
    setCurrentId(writeup.id);
    setFormData({
      ctf: writeup.ctf,
      challenge: writeup.challenge,
      category: writeup.category,
      difficulty: writeup.difficulty,
      summary: writeup.summary || '',
    });
    setCurrentView('editor');
    setTimeout(() => {
      if (editorRef.current) {
        editorRef.current.innerHTML = sanitize(writeup.content);
      }
    }, 50);
  };

  const handleView = (writeup) => {
    setViewingWriteup(writeup);
    setCurrentView('view');
  };

  const handleSave = async () => {
    if (!user) return;
    if (!formData.ctf || !formData.challenge) {
      showNotification('Enter the CTF name and challenge name before logging the case.', 'error');
      return;
    }

    setIsSaving(true);
    const content = sanitize(editorRef.current ? editorRef.current.innerHTML : '');

    let summary = formData.summary;
    if (!summary && editorRef.current) {
      const tempDiv = document.createElement('div');
      tempDiv.innerHTML = content;
      const text = (tempDiv.textContent || tempDiv.innerText || '').replace(EMPTY_REPORT_TEXT, '').trim();
      summary = text.substring(0, 120) + (text.length > 120 ? '…' : '');
    }

    const writeupData = { ...formData, summary, content };
    const isUpdate = Boolean(currentId);

    try {
      if (isUpdate) {
        await api.update(currentId, writeupData);
        showNotification('Case updated.');
      } else {
        await api.create(writeupData);
        showNotification('Case logged.');
      }
      await loadWriteups();
      setCurrentView('dashboard');
    } catch (err) {
      console.error('Save error:', err);
      showNotification(err.message || `Couldn't ${isUpdate ? 'update' : 'log'} the case. Try again.`, 'error');
    } finally {
      setIsSaving(false);
    }
  };

  const performDelete = async (id) => {
    try {
      await api.remove(id);
      setWriteups((prev) => prev.filter((w) => w.id !== id));
      showNotification('Case removed from the archive.');
      if (currentView === 'view' && viewingWriteup?.id === id) {
        setCurrentView('dashboard');
      }
    } catch (err) {
      console.error('Delete error:', err);
      showNotification("Couldn't remove the case. Try again.", 'error');
    }
  };

  // Two-step confirm — click once to arm, click again within 2.5s to remove.
  const handleDeleteClick = (e, id) => {
    e.stopPropagation();
    clearTimeout(confirmTimerRef.current);
    if (confirmDeleteId === id) {
      setConfirmDeleteId(null);
      performDelete(id);
    } else {
      setConfirmDeleteId(id);
      confirmTimerRef.current = setTimeout(() => setConfirmDeleteId(null), 2500);
    }
  };

  const execCommand = (command, value = null) => {
    document.execCommand(command, false, value);
    if (editorRef.current) editorRef.current.focus();
  };

  const formatCodeBlock = () => {
    const selection = window.getSelection();
    if (!selection.rangeCount) return;

    const range = selection.getRangeAt(0);
    const codeBlock = document.createElement('div');
    codeBlock.className =
      'bg-ink text-paper border border-khaki/40 rounded-sm p-4 my-4 font-mono text-sm overflow-x-auto whitespace-pre-wrap';
    codeBlock.textContent = selection.toString() || '// insert code here';

    range.deleteContents();
    range.insertNode(codeBlock);

    const p = document.createElement('p');
    p.innerHTML = '<br>';
    codeBlock.parentNode.insertBefore(p, codeBlock.nextSibling);
  };

  const filteredWriteups = writeups.filter(
    (w) =>
      w.ctf.toLowerCase().includes(searchTerm.toLowerCase()) ||
      w.challenge.toLowerCase().includes(searchTerm.toLowerCase()) ||
      w.category.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const DifficultyStamp = ({ difficulty, id, size = 'sm' }) => (
    <span
      className={`stamp-ink inline-flex items-center justify-center border-[3px] border-double border-stamp text-stamp font-display uppercase select-none ${
        size === 'lg' ? 'text-sm px-4 py-1.5 tracking-widest' : 'text-[10px] px-2.5 py-1 tracking-wider'
      }`}
      style={{ transform: `rotate(${stampTilt(id)}deg)` }}
    >
      {difficulty}
    </span>
  );

  const FolderTab = ({ category, className = '' }) => {
    const meta = CATEGORY_META[category] || CATEGORY_META.web;
    return (
      <span
        className={`font-display text-xs uppercase tracking-wide px-3 py-1 text-paper ${className}`}
        style={{ backgroundColor: meta.hex }}
        aria-label={meta.full}
      >
        {meta.name}
      </span>
    );
  };

  return (
    <div className="min-h-screen bg-ink text-paper font-mono flex flex-col md:flex-row selection:bg-stamp/40">
      {/* Toast */}
      {notification && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed top-4 right-4 z-50 flex items-center gap-2 bg-paper text-ink border-[3px] border-double px-5 py-3 font-display text-sm shadow-[4px_4px_0_rgba(0,0,0,0.35)] animate-stamp-in ${
            notification.type === 'error' ? 'border-stamp' : 'border-khaki'
          }`}
          style={{ transform: 'rotate(-1.5deg)' }}
        >
          {notification.type === 'error' ? <X size={16} className="text-stamp shrink-0" /> : <Stamp size={16} className="text-stamp shrink-0" />}
          <span>{notification.msg}</span>
        </div>
      )}

      {/* Sidebar / top bar */}
      <nav className="w-full md:w-64 md:h-screen md:sticky md:top-0 border-b md:border-b-0 md:border-r-[3px] border-khaki/40 bg-ink-raised flex flex-col flex-shrink-0">
        <div className="p-4 flex items-center justify-between md:block">
          <div className="flex items-center gap-2 text-paper">
            <Flag size={22} className="text-stamp" />
            <h1 className="font-display text-xl tracking-wide">PWNLOGS</h1>
          </div>
          <p className="hidden md:block text-xs text-pencil mt-1">Case archive for CTF exploits</p>
        </div>

        <div className="px-4 pb-4 flex gap-2 md:flex-col md:gap-2">
          <button
            onClick={() => setCurrentView('dashboard')}
            className={`flex-1 md:flex-none flex items-center gap-2 px-3 py-2 text-sm border transition-colors ${
              currentView === 'dashboard'
                ? 'bg-khaki/20 text-paper border-khaki'
                : 'border-transparent text-pencil hover:text-paper hover:border-khaki/50'
            }`}
          >
            <Archive size={16} />
            <span>All Cases</span>
          </button>

          <button
            onClick={handleCreateNew}
            className={`flex-1 md:flex-none flex items-center gap-2 px-3 py-2 text-sm border transition-colors ${
              currentView === 'editor'
                ? 'bg-khaki/20 text-paper border-khaki'
                : 'border-transparent text-pencil hover:text-paper hover:border-khaki/50'
            }`}
          >
            <Plus size={16} />
            <span>Open New Case</span>
          </button>
        </div>

        <div className="px-4 pb-4 flex gap-2 overflow-x-auto md:flex-col md:overflow-visible">
          {Object.entries(CATEGORY_META).map(([cat, meta]) => (
            <button
              key={cat}
              onClick={() => {
                setSearchTerm(cat);
                setCurrentView('dashboard');
              }}
              className="flex items-center gap-2 px-1 py-1.5 text-sm text-pencil hover:text-paper transition-colors shrink-0 md:shrink"
            >
              <span className="w-3 h-3 inline-block" style={{ backgroundColor: meta.hex }} aria-hidden="true" />
              <span className="whitespace-nowrap">{meta.name}</span>
            </button>
          ))}
        </div>

        <div className="hidden md:block mt-auto p-4 border-t border-khaki/30 text-xs text-pencil">
          <p className="uppercase tracking-wide text-pencil/80 font-display">Examiner</p>
          <p className="break-all text-paper/80">{user?.uid.substring(0, 18) || 'identifying…'}</p>
        </div>
      </nav>

      {/* Main content */}
      <main className="flex-1 overflow-y-auto p-5 md:p-10">
        {/* DASHBOARD */}
        {currentView === 'dashboard' && (
          <div className="max-w-6xl mx-auto space-y-8">
            <div className="flex flex-col md:flex-row md:justify-between md:items-end gap-4">
              <div>
                <h2 className="font-display text-3xl text-paper mb-1">Case Archive</h2>
                <p className="text-pencil text-sm">
                  {writeups.length} {writeups.length === 1 ? 'dossier' : 'dossiers'} on file.
                </p>
              </div>
              <div className="relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-pencil" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Search by CTF, challenge, or category"
                  aria-label="Search cases"
                  className="bg-ink border border-khaki/50 py-2 pl-9 pr-9 text-sm text-paper placeholder:text-pencil focus:outline-none focus:border-evidence w-full md:w-80"
                />
                {searchTerm && (
                  <button
                    onClick={() => setSearchTerm('')}
                    aria-label="Clear search"
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-pencil hover:text-paper"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>

            {writeups.length === 0 ? (
              <div className="text-center py-20 border border-dashed border-khaki/40 bg-ink-raised">
                <Flag size={40} className="mx-auto text-khaki mb-4" />
                <h3 className="font-display text-xl text-paper mb-2">The archive is empty.</h3>
                <p className="text-pencil mb-6">Log your first case to start tracking your exploits.</p>
                <button
                  onClick={handleCreateNew}
                  className="inline-flex items-center gap-2 bg-stamp text-paper hover:bg-stamp/80 px-5 py-2.5 font-display tracking-wide transition-colors"
                >
                  <Plus size={16} /> Open New Case
                </button>
              </div>
            ) : filteredWriteups.length === 0 ? (
              <div className="text-center py-16 border border-dashed border-khaki/40 bg-ink-raised">
                <Search size={32} className="mx-auto text-khaki mb-3" />
                <h3 className="text-paper mb-1">No cases match "{searchTerm}".</h3>
                <p className="text-pencil text-sm">Try a different CTF name, challenge, or category.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-x-6 gap-y-8">
                {filteredWriteups.map((item) => (
                  <div key={item.id} className="relative pt-2">
                    <FolderTab category={item.category} className="absolute -top-0 left-4 z-10" />
                    <div
                      onClick={() => handleView(item)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') handleView(item);
                      }}
                      className="group bg-paper text-ink p-5 pt-7 border border-ink/10 hover:border-evidence/70 transition-colors cursor-pointer flex flex-col h-full"
                    >
                      <div className="flex justify-between items-start gap-3 mb-3">
                        <div className="min-w-0">
                          <h3 className="font-display text-lg leading-snug mb-0.5 truncate">{item.challenge}</h3>
                          <p className="text-xs text-ink/60">{item.ctf}</p>
                          <p className="text-xs text-ink/60">{new Date(item.createdAt).toLocaleDateString()}</p>
                        </div>
                        <DifficultyStamp difficulty={item.difficulty} id={item.id} />
                      </div>

                      <p className="text-sm text-ink/80 line-clamp-3 mb-4 flex-grow">{item.summary}</p>

                      <div className="flex items-center justify-between mt-auto pt-3 border-t border-ink/10">
                        <span className="inline-flex items-center gap-1.5 text-xs text-evidence font-medium">
                          <FolderOpen size={14} /> Open file
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleEdit(item);
                            }}
                            aria-label={`Edit ${item.challenge}`}
                            className="text-ink/50 hover:text-evidence p-1.5"
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            onClick={(e) => handleDeleteClick(e, item.id)}
                            aria-label={confirmDeleteId === item.id ? `Confirm removal of ${item.challenge}` : `Remove ${item.challenge}`}
                            className={`p-1.5 text-xs flex items-center gap-1 ${
                              confirmDeleteId === item.id ? 'text-stamp font-semibold' : 'text-ink/50 hover:text-stamp'
                            }`}
                          >
                            <Trash2 size={15} />
                            {confirmDeleteId === item.id && <span>Confirm?</span>}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* VIEW: single case, read-only */}
        {currentView === 'view' && viewingWriteup && (
          <div className="max-w-3xl mx-auto space-y-6 pb-20 animate-folder-open">
            <div className="flex justify-between items-center">
              <button
                onClick={() => setCurrentView('dashboard')}
                className="inline-flex items-center gap-1 text-pencil hover:text-paper text-sm"
              >
                <ChevronLeft size={16} /> Back to archive
              </button>
              <div className="flex gap-2">
                <button
                  onClick={() => handleEdit(viewingWriteup)}
                  className="inline-flex items-center gap-2 border border-khaki/50 hover:border-evidence hover:text-evidence text-paper py-1.5 px-4 text-sm transition-colors"
                >
                  <Pencil size={14} /> Edit
                </button>
                <button
                  onClick={(e) => handleDeleteClick(e, viewingWriteup.id)}
                  className={`inline-flex items-center gap-2 border py-1.5 px-4 text-sm transition-colors ${
                    confirmDeleteId === viewingWriteup.id
                      ? 'border-stamp text-stamp'
                      : 'border-khaki/50 text-paper hover:border-stamp hover:text-stamp'
                  }`}
                >
                  <Trash2 size={14} /> {confirmDeleteId === viewingWriteup.id ? 'Confirm removal?' : 'Remove'}
                </button>
              </div>
            </div>

            <div className="bg-paper text-ink p-6 md:p-10 relative">
              <div className="absolute top-6 right-6 md:top-10 md:right-10">
                <DifficultyStamp difficulty={viewingWriteup.difficulty} id={viewingWriteup.id} size="lg" />
              </div>

              <FolderTab category={viewingWriteup.category} className="inline-block mb-5" />

              <h1 className="font-display text-3xl md:text-4xl leading-tight mb-4 pr-28">{viewingWriteup.challenge}</h1>

              <div className="text-sm text-ink/60 mb-8 pb-6 border-b-2 border-ink/10 space-y-0.5">
                <p>CTF: {viewingWriteup.ctf}</p>
                <p>Logged {new Date(viewingWriteup.createdAt).toLocaleString()}</p>
              </div>

              <div
                className="prose max-w-none font-sans text-ink/90 leading-relaxed prose-headings:font-display prose-a:text-evidence"
                dangerouslySetInnerHTML={{ __html: sanitize(viewingWriteup.content) }}
              />
            </div>
          </div>
        )}

        {/* EDITOR */}
        {currentView === 'editor' && (
          <div className="max-w-4xl mx-auto space-y-6 pb-20">
            <div className="flex flex-col md:flex-row md:justify-between md:items-end gap-4">
              <div>
                <h2 className="font-display text-3xl text-paper mb-1">{currentId ? 'Edit Case' : 'New Case'}</h2>
                <p className="text-pencil text-sm">Record the target, then write up how you solved it.</p>
              </div>
              <button
                onClick={handleSave}
                disabled={isSaving}
                className="inline-flex items-center gap-2 bg-stamp hover:bg-stamp/80 disabled:opacity-50 text-paper font-display tracking-wide py-2.5 px-6 transition-colors"
              >
                <Stamp size={18} />
                <span>{isSaving ? (currentId ? 'Updating…' : 'Logging…') : currentId ? 'Update Case' : 'Log Case'}</span>
              </button>
            </div>

            {/* Case intake */}
            <div className="bg-paper text-ink p-6">
              <h3 className="font-display text-sm uppercase tracking-wide text-ink/70 mb-5 pb-2 border-b border-ink/10">
                Case Intake
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div className="space-y-1.5">
                  <label className="block text-xs text-ink/60" htmlFor="ctf-name">
                    CTF Name *
                  </label>
                  <input
                    id="ctf-name"
                    type="text"
                    value={formData.ctf}
                    onChange={(e) => setFormData({ ...formData, ctf: e.target.value })}
                    placeholder="e.g. DEF CON Quals"
                    className="w-full bg-ink/5 border border-ink/20 py-2 px-3 text-ink focus:outline-none focus:border-evidence"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs text-ink/60" htmlFor="challenge-name">
                    Challenge Name *
                  </label>
                  <input
                    id="challenge-name"
                    type="text"
                    value={formData.challenge}
                    onChange={(e) => setFormData({ ...formData, challenge: e.target.value })}
                    placeholder="e.g. Buffer Overflow 1"
                    className="w-full bg-ink/5 border border-ink/20 py-2 px-3 text-ink focus:outline-none focus:border-evidence"
                  />
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <span className="block text-xs text-ink/60">Category</span>
                  <div className="flex flex-wrap gap-2">
                    {Object.entries(CATEGORY_META).map(([cat, meta]) => (
                      <button
                        key={cat}
                        type="button"
                        aria-pressed={formData.category === cat}
                        onClick={() => setFormData({ ...formData, category: cat })}
                        className={`font-display text-xs uppercase tracking-wide px-3 py-1.5 border-2 transition-opacity ${
                          formData.category === cat ? 'text-paper opacity-100' : 'text-paper opacity-50 hover:opacity-80'
                        }`}
                        style={{ backgroundColor: meta.hex, borderColor: meta.hex }}
                      >
                        {meta.name}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <span className="block text-xs text-ink/60">Difficulty</span>
                  <div className="flex flex-wrap gap-2">
                    {DIFFICULTIES.map((d) => (
                      <button
                        key={d}
                        type="button"
                        aria-pressed={formData.difficulty === d}
                        onClick={() => setFormData({ ...formData, difficulty: d })}
                        className={`font-display text-xs uppercase tracking-wide px-3 py-1.5 border-[3px] border-double transition-colors ${
                          formData.difficulty === d
                            ? 'border-stamp text-stamp'
                            : 'border-ink/20 text-ink/50 hover:border-ink/40'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <label className="block text-xs text-ink/60" htmlFor="summary">
                    Summary (optional — auto-generated from the report if left blank)
                  </label>
                  <input
                    id="summary"
                    type="text"
                    value={formData.summary}
                    onChange={(e) => setFormData({ ...formData, summary: e.target.value })}
                    placeholder="One line for the archive card"
                    className="w-full bg-ink/5 border border-ink/20 py-2 px-3 text-ink focus:outline-none focus:border-evidence"
                  />
                </div>
              </div>
            </div>

            {/* Report editor */}
            <div className="bg-paper text-ink flex flex-col min-h-[460px]">
              <div className="border-b border-ink/10 p-2 flex items-center gap-1 flex-wrap sticky top-0 bg-paper z-10">
                <button onClick={() => execCommand('formatBlock', 'H1')} className="px-2.5 py-1.5 text-sm text-ink/60 hover:text-evidence hover:bg-ink/5 font-bold">
                  H1
                </button>
                <button onClick={() => execCommand('formatBlock', 'H2')} className="px-2.5 py-1.5 text-sm text-ink/60 hover:text-evidence hover:bg-ink/5 font-bold">
                  H2
                </button>
                <button onClick={() => execCommand('formatBlock', 'P')} className="px-2.5 py-1.5 text-sm text-ink/60 hover:text-evidence hover:bg-ink/5">
                  P
                </button>

                <div className="w-px h-5 bg-ink/15 mx-1.5" />

                <button onClick={() => execCommand('bold')} title="Bold" className="p-2 text-ink/60 hover:text-evidence hover:bg-ink/5">
                  <Bold size={15} />
                </button>
                <button onClick={() => execCommand('italic')} title="Italic" className="p-2 text-ink/60 hover:text-evidence hover:bg-ink/5">
                  <Italic size={15} />
                </button>
                <button onClick={() => execCommand('insertUnorderedList')} title="Bullet list" className="p-2 text-ink/60 hover:text-evidence hover:bg-ink/5">
                  <List size={15} />
                </button>

                <div className="w-px h-5 bg-ink/15 mx-1.5" />

                <button onClick={formatCodeBlock} className="p-2 text-ink/60 hover:text-evidence hover:bg-ink/5 flex items-center gap-1.5">
                  <Code size={15} /> <span className="text-xs">Code block</span>
                </button>

                <div className="ml-auto px-3 text-xs text-ink/40">Paste screenshots directly into the report.</div>
              </div>

              <div
                ref={editorRef}
                className="relative p-6 pl-8 flex-grow outline-none overflow-y-auto prose max-w-none font-sans text-sm leading-relaxed border-l-2 border-stamp/30"
                contentEditable="true"
                suppressContentEditableWarning={true}
                style={{ minHeight: '380px' }}
                onKeyDown={(e) => {
                  if (e.key === 'Tab') {
                    e.preventDefault();
                    document.execCommand('insertHTML', false, '&#009');
                  }
                }}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
