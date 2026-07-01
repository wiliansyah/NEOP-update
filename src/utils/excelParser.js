import * as XLSX from 'xlsx';

export const parseHRFile = async (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        
        const sheetName = workbook.SheetNames.find(name => name.toLowerCase().includes('dev 2026')) || workbook.SheetNames[0];
        const worksheet = workbook.Sheets[sheetName];
        
        const json = XLSX.utils.sheet_to_json(worksheet, { range: 1 });
        resolve(json);
      } catch (err) {
        reject(err);
      }
    };
    reader.readAsArrayBuffer(file);
  });
};

export const parseLMSFile = async (file) => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target.result);
        const workbook = XLSX.read(data, { type: 'array' });
        
        const worksheet = workbook.Sheets[workbook.SheetNames[0]];
        const json = XLSX.utils.sheet_to_json(worksheet);
        resolve(json);
      } catch (err) {
        reject(err);
      }
    };
    reader.readAsArrayBuffer(file);
  });
};

const REQUIRED_MODULES = [
  { id: "Company Profile Meratus Group", matchers: ["company profile"] },
  { id: "Company Regulation (Indonesian)", matchers: ["company regulation"] }, // special exclude English rule below
  { id: "Corporate Culture", matchers: ["corporate culture", "corporate value"] },
  { id: "Good Corporate Governance", matchers: ["good corporate governance", "gcg"] },
  { id: "Introduction to E-Pact", matchers: ["e-pact", "epact"] },
  { id: "Intro to HRIS & Time Management", matchers: ["hris"] },
  { id: "Intro to PeopleStrong Learning", matchers: ["peoplestrong"] },
  { id: "Meratus's New Vision and Mission", matchers: ["vision and mission", "visi misi"] },
  { id: "MQS: P3W Awareness", matchers: ["mqs", "p3w"] },
  { id: "Quality Awareness", matchers: ["quality awareness"] },
  { id: "Safety Leadership", matchers: ["safety leadership"] },
  { id: "Intro to Objectives & Key Results", matchers: ["objectives & key results", "okr"] }
];

export const processCrossReference = (hrData, lmsData) => {
  const lmsRecordsByUser = new Map();
  
  lmsData.forEach(row => {
    // We group by Name to aggregate their multiple course records
    const name = row['Name'] || row['User Name'];
    if (name) {
      const key = name.toString().trim().toLowerCase();
      if (!lmsRecordsByUser.has(key)) {
        lmsRecordsByUser.set(key, { email: row['Email'], records: [] });
      }
      lmsRecordsByUser.get(key).records.push(row);
    }
  });

  const processedRecords = hrData
    .filter(hrRow => {
      // 1. Must be a valid person and not cancelled/unknown
      const nameStr = hrRow['New Joiner Name'] || hrRow['Candidate Name'];
      if (!nameStr) return false;
      
      const cleanName = nameStr.toString().trim().toLowerCase();
      if (!cleanName || 
          cleanName === 'unknown' || 
          cleanName.includes('cancel') || 
          cleanName === 'tbd' || 
          cleanName === 'n/a' ||
          cleanName === '0') {
        return false;
      }
      
      // 2. Must be External Source (External or 0)
      const sourceStr = String(hrRow['Employee Source'] || hrRow['External/Internal'] || '').toLowerCase();
      // If it says 'internal', we skip them.
      if (sourceStr.includes('internal')) return false;
      
      return true;
    })
    .map(hrRow => {
      const nameStr = hrRow['New Joiner Name'] || hrRow['Candidate Name'];
      const hrName = nameStr.toString().trim().toLowerCase();
      
      // Try to find the user in LMS Data. 
      let matchedLmsUser = lmsRecordsByUser.get(hrName);
      if (!matchedLmsUser) {
        // Fuzzy match: Word overlap
        const hrWords = hrName.split(/\s+/).filter(w => w.length > 2); // only significant words
        let bestMatch = null;
        let highestOverlap = 0;

        for (const [lmsName, lmsData] of lmsRecordsByUser.entries()) {
          const lmsWords = lmsName.split(/\s+/);
          let overlapCount = 0;
          
          for(const hw of hrWords) {
             if(lmsWords.includes(hw)) overlapCount++;
          }
          
          // Require at least 2 matching words (e.g. First and Last name), or 1 if the name is very short
          const requiredOverlap = hrWords.length <= 2 ? 1 : 2;
          
          if (overlapCount >= requiredOverlap && overlapCount > highestOverlap) {
              highestOverlap = overlapCount;
              bestMatch = lmsData;
          }
        }
        
        if (bestMatch) {
            matchedLmsUser = bestMatch;
        }
      }
      
      const lmsRecords = matchedLmsUser ? matchedLmsUser.records : [];
      const extractedEmail = matchedLmsUser ? matchedLmsUser.email : null;
      
      let empid = hrRow['Employee ID'] || hrRow['EmpID'] || hrRow['NIK'];
      if (!empid && lmsRecords.length > 0) {
        empid = lmsRecords[0]['Empid'] || lmsRecords[0]['Employee ID'];
      }
      
      const moduleStatus = {};
      REQUIRED_MODULES.forEach(m => {
          moduleStatus[m.id] = { taken: false, passed: false };
      });

      lmsRecords.forEach(r => {
        const courseNameRaw = r['Course Name'] || r['Course Title'] || '';
        const courseName = courseNameRaw.toString().toLowerCase().trim();
        
        // Explicitly ignore the English version of Company Regulation
        if (courseName.includes("company regulation") && courseName.includes("english version")) {
          return;
        }

        const res = r['Result'] ? r['Result'].toString().toLowerCase() : '';
        const sc = r['Score (in %)'] || r['Course Completion Status (%)'];
        
        // "Mengerjakan" (Taken) = complete, pass, fail, or 100%
        const isTaken = res.includes('complete') || res.includes('pass') || res.includes('fail') || sc == 100;
        // Passed = pass, or complete (if not explicitly fail), or 100%
        const isPassed = res.includes('pass') || (res.includes('complete') && !res.includes('fail')) || sc == 100;

        if (isTaken) {
          const matchedMod = REQUIRED_MODULES.find(m => 
            m.matchers.some(matcher => courseName.includes(matcher))
          );
          if (matchedMod) {
            moduleStatus[matchedMod.id].taken = true;
            if (isPassed) {
              moduleStatus[matchedMod.id].passed = true;
            }
          }
        }
      });

      const missingModules = REQUIRED_MODULES.filter(m => !moduleStatus[m.id].taken).map(m => m.id);
      const failedModules = REQUIRED_MODULES.filter(m => moduleStatus[m.id].taken && !moduleStatus[m.id].passed).map(m => m.id);
      
      const completedModulesCount = REQUIRED_MODULES.filter(m => moduleStatus[m.id].taken).length;
      const passedModulesCount = REQUIRED_MODULES.filter(m => moduleStatus[m.id].passed).length;

      const completed = missingModules.length === 0;
      const allPassed = passedModulesCount === 12;

      let rawJoinDate = hrRow['Join date'] || hrRow['Join Date'];
      let displayJoinDate = rawJoinDate;
      let timestamp = null;
      if (typeof rawJoinDate === 'number') {
        const date = new Date(Math.round((rawJoinDate - 25569) * 86400 * 1000));
        displayJoinDate = date.toLocaleDateString('en-CA'); 
        timestamp = date.getTime();
      } else if (rawJoinDate instanceof Date) {
        displayJoinDate = rawJoinDate.toLocaleDateString('en-CA');
        timestamp = rawJoinDate.getTime();
      } else if (typeof rawJoinDate === 'string') {
        const date = new Date(rawJoinDate);
        if (!isNaN(date.getTime())) {
          displayJoinDate = date.toLocaleDateString('en-CA');
          timestamp = date.getTime();
        }
      }

      // We ensure empid is a safe string for Firebase doc ID
      const safeEmpid = empid ? String(empid).trim() : nameStr.trim();

      return {
        id: Math.random().toString(36).substr(2, 9),
        empid: safeEmpid || "Unknown",
        name: nameStr || "Unknown",
        email: extractedEmail || "", 
        joinDate: displayJoinDate || "Unknown",
        joinTimestamp: timestamp || 0,
        position: hrRow['PositionName'] || hrRow['Position'] || "-",
        department: hrRow['Department'] || "-",
        sbu: hrRow['Group SBU/SFU'] || "-",
        legalEntity: hrRow['Legal Entity'] || "-",
        level: hrRow['Grade'] || hrRow['Level'] || "-",
        l1Manager: hrRow['L1'] || "-",
        completed, // taken 12/12
        allPassed, // passed 12/12
        completedModulesCount,
        passedModulesCount,
        missingModules,
        failedModules,
        lmsRecordsFound: lmsRecords.length,
      };
  });

  return processedRecords;
};
