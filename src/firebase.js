import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
import { getFirestore, collection, doc, setDoc, getDocs, serverTimestamp } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyBTaCoDH1xA-Qyw4gz_m0WLrt0UMMF2iso",
  authDomain: "cloud-c5271.firebaseapp.com",
  projectId: "cloud-c5271",
  storageBucket: "cloud-c5271.firebasestorage.app",
  messagingSenderId: "1005218981535",
  appId: "1:1005218981535:web:4aa75bd955553e41abe4aa",
  measurementId: "G-VWC98B8Y3R"
};

const app = initializeApp(firebaseConfig);
const analytics = typeof window !== 'undefined' ? getAnalytics(app) : null;
export const db = getFirestore(app);

// Save individual employee records (Upsert: Update if exists, Insert if new)
export const syncEmployeesToFirebase = async (employeesData) => {
  try {
    const promises = employeesData.map((emp) => {
      // Use EmpID if available, fallback to Name (sanitized to be a valid document ID)
      const rawId = emp.empid || emp.name;
      const safeId = String(rawId).replace(/[^a-zA-Z0-9_-]/g, '_'); 
      
      const empRef = doc(db, "employees", safeId);
      return setDoc(empRef, {
        ...emp,
        lastUpdated: serverTimestamp()
      }, { merge: true }); // merge: true ensures it updates existing documents
    });

    await Promise.all(promises);
    return true;
  } catch (e) {
    console.error("Error syncing employees: ", e);
    return false;
  }
};

// Load all stacked historical employees from Firebase
export const loadEmployeesFromFirebase = async () => {
  try {
    const querySnapshot = await getDocs(collection(db, "employees"));
    const employees = [];
    querySnapshot.forEach((doc) => {
      employees.push({ ...doc.data(), firebaseId: doc.id });
    });
    return employees;
  } catch (e) {
    console.error("Error loading employees: ", e);
    return [];
  }
};
