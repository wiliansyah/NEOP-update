import React, { useState, useEffect } from 'react';
import { UploadCloud, CheckCircle, Mail, BarChart3, Users, Clock, Filter } from 'lucide-react';
import { parseHRFile, parseLMSFile, processCrossReference } from './utils/excelParser';
import { syncEmployeesToFirebase, loadEmployeesFromFirebase } from './firebase';
import './index.css';

function App() {
  const [hrFile, setHrFile] = useState(null);
  const [lmsFile, setLmsFile] = useState(null);
  
  // All data from Firebase + newly processed
  const [allData, setAllData] = useState([]);
  
  const [isProcessing, setIsProcessing] = useState(false);
  const [firebaseStatus, setFirebaseStatus] = useState('Loading data from server...');

  // Filters
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [statusFilter, setStatusFilter] = useState('All');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [sortConfig, setSortConfig] = useState({ key: 'joinTimestamp', direction: 'desc' });

  // ... (email modal state is unchanged)
  const [showEmailModal, setShowEmailModal] = useState(false);
  const [emailSubject, setEmailSubject] = useState('[Reminder] Penyelesaian CCT Wajib - Meratus Basic Knowledge');
  const [emailBody, setEmailBody] = useState(`Dear Bapak/Ibu,

Semoga email ini mendapati Bapak/Ibu dalam keadaan sehat dan produktif.

Melalui email ini, kami ingin mengingatkan kembali mengenai penyelesaian kewajiban Core Competency Training (CCT) yaitu 12 modul Meratus Basic Knowledge di platform PeopleStrong. Berdasarkan pengecekan kami di sistem, status penyelesaian modul Bapak/Ibu saat ini belum mencapai 100%.

Sebagai informasi, modul pembelajaran ini adalah fondasi penting bagi setiap karyawan untuk memahami nilai dan proses bisnis di Meratus Group. Oleh karena itu, penyelesaian modul ini bersifat wajib dan sangat kami harapkan dapat diselesaikan sesuai batas waktu.

Panduan Akses Modul di PeopleStrong:
Bapak/Ibu dapat mengakses modul tersebut melalui salah satu langkah berikut:
- Opsi 1: Menu Learning Module -> My Courses
- Opsi 2: Menu Learning Module -> Catalog -> New Employee Orientation Program

Apabila Bapak/Ibu telah menyelesaikan modul ini, atau jika terdapat kendala teknis saat mengakses sistem, silakan me-reply email ini agar dapat kami bantu tindak lanjuti.

Terima kasih atas waktu, perhatian, serta komitmen Bapak/Ibu terhadap proses pembelajaran di Meratus Academy.

Best Regards,
Ilham Wiliansyah
Learning & Culture | Meratus Academy`);

  // Load from Firebase on mount
  useEffect(() => {
    const loadData = async () => {
      const data = await loadEmployeesFromFirebase();
      setAllData(data);
      if (data.length > 0) {
        setFirebaseStatus(`Loaded ${data.length} records from server.`);
      } else {
        setFirebaseStatus('No historical data found. Please upload files.');
      }
    };
    loadData();
  }, []);

  const handleHRDrop = async (e) => {
    e.preventDefault();
    const file = e.dataTransfer ? e.dataTransfer.files[0] : e.target.files[0];
    if (file) setHrFile(file);
  };

  const handleLMSDrop = async (e) => {
    e.preventDefault();
    const file = e.dataTransfer ? e.dataTransfer.files[0] : e.target.files[0];
    if (file) setLmsFile(file);
  };

  const processData = async () => {
    if (!hrFile || !lmsFile) return;
    setIsProcessing(true);
    setFirebaseStatus('Processing and saving to server...');
    try {
      const hrJson = await parseHRFile(hrFile);
      const lmsJson = await parseLMSFile(lmsFile);
      
      const records = processCrossReference(hrJson, lmsJson);
      
      const success = await syncEmployeesToFirebase(records);
      
      if (success) {
        const newData = await loadEmployeesFromFirebase();
        setAllData(newData);
        setFirebaseStatus('Sync complete!');
      } else {
        setFirebaseStatus('Failed to sync to server.');
      }
    } catch (err) {
      console.error(err);
      alert("Error processing files. Please check the console.");
    } finally {
      setIsProcessing(false);
      setHrFile(null);
      setLmsFile(null);
    }
  };

  const getStatus = (u) => {
    if (u.allPassed) return "Passed";
    if (u.completed) return "Not Passed";
    return "Not Yet Completed";
  };

  let filteredData = allData.filter(user => {
    if (startDate || endDate) {
      if (!user.joinTimestamp) return false;
      const startTs = startDate ? new Date(startDate).getTime() : 0;
      const endTs = endDate ? new Date(endDate).getTime() : Infinity;
      if (user.joinTimestamp < startTs || user.joinTimestamp > endTs) return false;
    }

    if (statusFilter !== 'All') {
      const st = getStatus(user);
      if (statusFilter === 'Completed') {
        if (!user.completed) return false;
      } else {
        if (st !== statusFilter) return false;
      }
    }

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      if (!user.name.toLowerCase().includes(term) && !(user.sbu && user.sbu.toLowerCase().includes(term))) {
        return false;
      }
    }

    return true;
  });

  // Apply sorting
  filteredData = filteredData.sort((a, b) => {
    let valA = a[sortConfig.key];
    let valB = b[sortConfig.key];

    if (sortConfig.key === 'progress') {
      valA = a.completedModulesCount || 0;
      valB = b.completedModulesCount || 0;
    }

    // Handle missing values
    if (valA === undefined || valA === null) valA = '';
    if (valB === undefined || valB === null) valB = '';

    if (typeof valA === 'string') valA = valA.toLowerCase();
    if (typeof valB === 'string') valB = valB.toLowerCase();

    if (valA < valB) return sortConfig.direction === 'asc' ? -1 : 1;
    if (valA > valB) return sortConfig.direction === 'asc' ? 1 : -1;
    return 0;
  });

  const requestSort = (key) => {
    let direction = 'asc';
    if (sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const clearFilters = () => {
    setSearchTerm('');
    setStatusFilter('All');
    setStartDate('');
    setEndDate('');
  };

  const exportToCSV = () => {
    if (filteredData.length === 0) {
      alert("No data to export!");
      return;
    }
    const headers = ['Name', 'Email', 'SBU', 'Level', 'Manager', 'Join Date', 'Completion (Taken)', 'Missing Modules', 'Failed Modules', 'Status'];
    const rows = filteredData.map(u => [
      u.name,
      u.email || 'N/A',
      u.sbu || 'N/A',
      u.level || 'N/A',
      u.l1Manager || 'N/A',
      u.joinDate || 'N/A',
      `${u.completedModulesCount || 0}/12`,
      (u.missingModules || []).join(' | '),
      (u.failedModules || []).join(' | '),
      getStatus(u)
    ]);
    
    const csvContent = "data:text/csv;charset=utf-8," 
      + headers.join(",") + "\n" 
      + rows.map(e => e.map(cell => `"${(cell || '').toString().replace(/"/g, '""')}"`).join(",")).join("\n");
      
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `LMS_Report_${new Date().toISOString().slice(0,10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const toggleSelection = (id) => {
    const newSelected = new Set(selectedIds);
    if (newSelected.has(id)) newSelected.delete(id);
    else newSelected.add(id);
    setSelectedIds(newSelected);
  };

  const toggleAll = () => {
    if (selectedIds.size === filteredData.filter(u => !u.completed).length) {
      setSelectedIds(new Set());
    } else {
      const allIncompleteIds = filteredData.filter(u => !u.completed).map(u => u.firebaseId || u.id);
      setSelectedIds(new Set(allIncompleteIds));
    }
  };

  const openEmailModal = () => {
    if (selectedIds.size === 0) {
      alert("Please select at least one employee from the list.");
      return;
    }
    setShowEmailModal(true);
  };
  // KPI Data
  const total = filteredData.length;
  const passedCount = filteredData.filter(r => r.allPassed).length;
  const incompleteCount = filteredData.filter(r => !r.completed).length;

  return (
    <div className="app-container">
      <header className="header">
        <div>
          <h1>LMS Training Dashboard</h1>
          <p style={{ color: 'var(--text-muted)' }}>Secure Server-Synced Dashboard</p>
        </div>
        <div style={{ display: 'flex', gap: '1rem' }}>
          <button className="btn" onClick={exportToCSV} style={{ background: 'var(--surface)', border: '1px solid var(--surface-border)', color: 'var(--text-dark)' }}>
            Export CSV
          </button>
          <button className="btn" onClick={openEmailModal} disabled={selectedIds.size === 0}>
            <Mail size={18} /> Send Bulk Reminders ({selectedIds.size})
          </button>
        </div>
      </header>

      {/* Upload Section */}
      <div className="glass-panel dropzone-container" style={{ marginBottom: '2rem' }}>
        <div 
          className={`dropzone ${hrFile ? 'active' : ''}`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleHRDrop}
          onClick={() => document.getElementById('hr-upload').click()}
        >
          <input type="file" id="hr-upload" hidden onChange={handleHRDrop} accept=".xlsx,.xls" />
          <Users size={48} className="dropzone-icon" />
          <h3>1. HR Position Data</h3>
          <p>{hrFile ? hrFile.name : "Drag & drop Position Management Excel file"}</p>
        </div>

        <div 
          className={`dropzone ${lmsFile ? 'active' : ''}`}
          onDragOver={(e) => e.preventDefault()}
          onDrop={handleLMSDrop}
          onClick={() => document.getElementById('lms-upload').click()}
        >
          <input type="file" id="lms-upload" hidden onChange={handleLMSDrop} accept=".xlsx,.xls" />
          <BarChart3 size={48} className="dropzone-icon" />
          <h3>2. Enterprise LMS Data</h3>
          <p>{lmsFile ? lmsFile.name : "Drag & drop Enterprise LMS Excel file"}</p>
        </div>

        <div style={{ gridColumn: '1 / -1', textAlign: 'center', display: 'flex', flexDirection: 'column', alignItems: 'center' }}>
          <button 
            className="btn" 
            onClick={processData}
            disabled={!hrFile || !lmsFile || isProcessing}
            style={{ padding: '1rem 3rem', fontSize: '1.2rem', marginBottom: '1rem' }}
          >
            {isProcessing ? 'Processing & Syncing...' : 'Analyze & Sync Data'}
          </button>
          <span style={{ color: 'var(--text-muted)' }}>{firebaseStatus}</span>
        </div>
      </div>

      {/* Dashboard Section */}
      <div className="glass-panel" style={{ marginBottom: '2rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginBottom: '1.5rem' }}>
          <Filter size={20} color="var(--primary)" />
          <h3 style={{ margin: 0 }}>Filter Employee Data</h3>
          <button className="btn" onClick={clearFilters} style={{ marginLeft: 'auto', padding: '0.4rem 0.8rem', fontSize: '0.8rem', background: 'var(--surface)', border: '1px solid var(--surface-border)', color: 'var(--text-muted)' }}>
            Clear Filters
          </button>
        </div>
        <div style={{ display: 'flex', gap: '1rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', flexDirection: 'column', flex: 1, minWidth: '200px' }}>
            <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Search</label>
            <input 
              type="text" 
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Search name/SBU..."
              style={{ padding: '0.5rem', borderRadius: '8px', border: '1px solid var(--surface-border)', background: 'var(--input-bg)', color: 'var(--text)' }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Status Filter</label>
            <select 
              value={statusFilter} 
              onChange={e => setStatusFilter(e.target.value)}
              style={{ padding: '0.5rem', borderRadius: '8px', border: '1px solid var(--surface-border)', background: 'var(--input-bg)', color: 'var(--text)', minWidth: '150px' }}
            >
              <option value="All">All</option>
              <option value="Completed">Completed (All 12 Taken)</option>
              <option value="Passed">Passed (All 12 Passed)</option>
              <option value="Not Passed">Not Passed (Has Failed Modules)</option>
              <option value="Not Yet Completed">Not Yet Completed (&lt;12 Taken)</option>
            </select>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Join Date (From)</label>
            <input 
              type="date" 
              value={startDate} 
              onChange={e => setStartDate(e.target.value)}
              style={{ padding: '0.5rem', borderRadius: '8px', border: '1px solid var(--surface-border)', background: 'var(--input-bg)', color: 'var(--text)' }}
            />
          </div>
          <div style={{ display: 'flex', flexDirection: 'column' }}>
            <label style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Join Date (To)</label>
            <input 
              type="date" 
              value={endDate} 
              onChange={e => setEndDate(e.target.value)}
              style={{ padding: '0.5rem', borderRadius: '8px', border: '1px solid var(--surface-border)', background: 'var(--input-bg)', color: 'var(--text)' }}
            />
          </div>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="glass-panel kpi-card">
          <Users size={32} color="var(--primary)" style={{ margin: '0 auto' }}/>
          <div className="kpi-value">{total}</div>
          <div className="kpi-label">Filtered Joiners</div>
        </div>
        <div className="glass-panel kpi-card">
          <CheckCircle size={32} color="#059669" style={{ margin: '0 auto' }}/>
          <div className="kpi-value" style={{ color: '#059669' }}>{passedCount}</div>
          <div className="kpi-label">Passed All 12</div>
        </div>
        <div className="glass-panel kpi-card">
          <Clock size={32} color="#DC2626" style={{ margin: '0 auto' }}/>
          <div className="kpi-value" style={{ color: '#DC2626' }}>{incompleteCount}</div>
          <div className="kpi-label">Not Yet Completed</div>
        </div>
      </div>

      <div className="glass-panel" style={{ overflowX: 'auto', padding: '1rem' }}>
        {filteredData.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)' }}>
            No employee records match the current filters.
          </div>
        ) : (
          <table>
            <thead>
              <tr>
                <th style={{ width: '40px' }}>
                  <input 
                    type="checkbox" 
                    onChange={toggleAll} 
                    checked={selectedIds.size > 0 && selectedIds.size === filteredData.filter(u => !u.completed).length}
                  />
                </th>
                <th onClick={() => requestSort('name')} style={{ cursor: 'pointer' }}>
                  Name / SBU {sortConfig.key === 'name' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th onClick={() => requestSort('joinTimestamp')} style={{ cursor: 'pointer' }}>
                  Join Date {sortConfig.key === 'joinTimestamp' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th onClick={() => requestSort('progress')} style={{ cursor: 'pointer' }}>
                  Completion (12 Mods) {sortConfig.key === 'progress' ? (sortConfig.direction === 'asc' ? '↑' : '↓') : ''}
                </th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filteredData.map(user => {
                const uid = user.firebaseId || user.id;
                const completedCount = user.completedModulesCount || 0;
                const progressPct = Math.round((completedCount / 12) * 100);
                const initials = user.name.split(' ').map(n => n[0]).filter(Boolean).join('').substring(0, 2).toUpperCase();

                return (
                  <tr key={uid}>
                    <td>
                      {!user.completed && (
                        <input 
                          type="checkbox" 
                          checked={selectedIds.has(uid)}
                          onChange={() => toggleSelection(uid)}
                        />
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
                        <div style={{ width: '36px', height: '36px', minWidth: '36px', borderRadius: '4px', background: '#EFF6FF', color: 'var(--primary)', border: '1px solid #BFDBFE', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 'bold', fontSize: '0.85rem' }}>
                          {initials}
                        </div>
                        <div>
                          <div style={{ fontWeight: 600, color: 'var(--text-dark)' }}>{user.name}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                            {user.sbu} | Lvl {user.level} | {user.l1Manager}
                          </div>
                        </div>
                      </div>
                    </td>
                    <td style={{ fontWeight: 500, whiteSpace: 'nowrap' }}>{user.joinDate}</td>
                    <td style={{ minWidth: '250px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                        <span style={{ fontWeight: '700', color: 'var(--text-dark)' }}>{completedCount} / 12 Taken</span>
                        <span style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--text-muted)' }}>{progressPct}%</span>
                      </div>
                      <div style={{ width: '100%', height: '6px', background: '#E4E4E7', borderRadius: '2px', marginBottom: '0.75rem', overflow: 'hidden' }}>
                        <div style={{ width: `${progressPct}%`, height: '100%', background: progressPct === 100 ? 'var(--success)' : 'var(--primary)', borderRadius: '2px' }} />
                      </div>
                      {!user.completed && user.missingModules && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                          {user.missingModules.map(mod => (
                            <span key={mod} style={{ background: 'var(--danger-bg)', color: 'var(--danger)', padding: '4px 6px', borderRadius: '4px', fontSize: '0.7rem', fontWeight: 600, border: '1px solid var(--danger-border)' }}>
                              Missing: {mod}
                            </span>
                          ))}
                        </div>
                      )}
                      {user.completed && !user.allPassed && user.failedModules && (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '6px' }}>
                          {user.failedModules.map(mod => (
                            <span key={mod} style={{ background: '#FEF3C7', color: '#B45309', padding: '4px 6px', borderRadius: '4px', fontSize: '0.7rem', fontWeight: 600, border: '1px solid #FDE68A' }}>
                              Failed: {mod}
                            </span>
                          ))}
                        </div>
                      )}
                    </td>
                    <td>
                      {user.allPassed ? (
                        <span className="badge" style={{ background: '#ECFDF5', color: '#047857', border: '1px solid #A7F3D0', padding: '4px 8px', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600 }}>Passed All 12</span>
                      ) : user.completed ? (
                        <span className="badge" style={{ background: '#FEF3C7', color: '#B45309', border: '1px solid #FDE68A', padding: '4px 8px', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600 }}>Not Passed</span>
                      ) : (
                        <span className="badge" style={{ background: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid var(--danger-border)', padding: '4px 8px', borderRadius: '4px', fontSize: '0.75rem', fontWeight: 600 }}>Not Yet Completed</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {/* Email Editor Modal */}
      {showEmailModal && (
        <div className="modal-overlay">
          <div className="glass-panel" style={{ width: '800px', maxWidth: '95%', maxHeight: '95vh', overflowY: 'auto', background: '#FFFFFF' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
              <h2 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--text-dark)' }}>
                <Mail /> Review Email Draft
              </h2>
              <button className="btn" onClick={() => setShowEmailModal(false)} style={{ padding: '0.5rem', background: 'var(--surface)', border: '1px solid var(--surface-border)', color: 'var(--text-muted)' }}>
                ✕
              </button>
            </div>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                  <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 600 }}>BCC (Recipients):</label>
                  <button 
                    className="btn" 
                    style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem', background: '#E2E8F0', color: '#334155', boxShadow: 'none', gap: '4px' }}
                    onClick={() => {
                      const validEmails = filteredData.filter(u => selectedIds.has(u.firebaseId || u.id) && u.email).map(u => u.email);
                      navigator.clipboard.writeText(validEmails.join('; '));
                      alert('Valid emails copied to clipboard! You can paste this directly into Outlook if the automatic link fails.');
                    }}
                  >
                    Copy Valid Emails Only
                  </button>
                </div>
                <div style={{ 
                  background: '#F8FAFC', border: '1px solid var(--surface-border)', 
                  padding: '0.75rem', borderRadius: '8px', color: 'var(--text-dark)', 
                  fontSize: '0.85rem', maxHeight: '120px', overflowY: 'auto' 
                }}>
                  {filteredData.filter(u => selectedIds.has(u.firebaseId || u.id)).map(u => (
                     <span key={u.id} style={{ display: 'inline-block', background: u.email ? '#E2E8F0' : '#FEE2E2', color: u.email ? 'inherit' : '#991B1B', padding: '4px 8px', borderRadius: '6px', marginRight: '6px', marginBottom: '6px', fontWeight: 500 }}>
                        {u.name} {u.email ? `<${u.email}>` : '[NO EMAIL IN DATA]'}
                     </span>
                  ))}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <label style={{ marginBottom: '0.25rem', fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 600 }}>CC:</label>
                <input 
                  type="text" 
                  value="ilham.wiliansyah@meratus.com"
                  readOnly
                  style={{ width: '100%', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--surface-border)', boxSizing: 'border-box', background: '#F8FAFC', color: 'var(--text-muted)' }}
                />
              </div>

              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <label style={{ marginBottom: '0.25rem', fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 600 }}>Subject:</label>
                <input 
                  type="text" 
                  value={emailSubject} 
                  onChange={e => setEmailSubject(e.target.value)}
                  style={{ width: '100%', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--primary)', boxSizing: 'border-box', fontWeight: '600' }}
                />
              </div>
              
              <div style={{ display: 'flex', flexDirection: 'column' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                  <label style={{ fontSize: '0.85rem', color: 'var(--text-muted)', fontWeight: 600 }}>Body:</label>
                  <button 
                    className="btn" 
                    style={{ padding: '0.25rem 0.5rem', fontSize: '0.75rem', background: '#E2E8F0', color: '#334155', boxShadow: 'none' }}
                    onClick={() => {
                      navigator.clipboard.writeText(emailBody);
                      alert('Email body copied to clipboard!');
                    }}
                  >
                    Copy Body
                  </button>
                </div>
                <textarea 
                  value={emailBody}
                  onChange={e => setEmailBody(e.target.value)}
                  style={{ width: '100%', height: '250px', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--surface-border)', boxSizing: 'border-box', resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '1rem', marginTop: '1rem' }}>
                <button className="btn" onClick={() => setShowEmailModal(false)} style={{ background: '#F1F5F9', color: '#334155', boxShadow: 'none' }}>
                  Cancel
                </button>
                <button className="btn" onClick={() => {
                  const validEmails = filteredData.filter(u => selectedIds.has(u.firebaseId || u.id) && u.email).map(u => u.email);
                  if (validEmails.length === 0) {
                    alert("None of the selected employees have a valid email address.");
                    return;
                  }
                  
                  // Copy emails to clipboard automatically as a fallback
                  navigator.clipboard.writeText(validEmails.join('; '));
                  
                  const bccList = validEmails.join(';');
                  const outlookWebLink = `https://outlook.office.com/mail/deeplink/compose?cc=ilham.wiliansyah@meratus.com&bcc=${encodeURIComponent(bccList)}&subject=${encodeURIComponent(emailSubject)}&body=${encodeURIComponent(emailBody)}`;
                  
                  if (outlookWebLink.length > 2000) {
                    alert("WARNING: The email list is very long. Outlook Web might fail to load the BCC or Body automatically.\n\nThe valid BCC emails have been copied to your clipboard automatically! Just paste them into Outlook if it's empty.");
                  }
                  
                  window.open(outlookWebLink, '_blank');
                  setShowEmailModal(false);
                }}>
                  <Mail size={18} /> Launch Outlook Web
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default App;
