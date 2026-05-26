/* Seed data — South India / Chennai */

const CHENNAI_ADDRESSES = [
  '42, Anna Salai, T. Nagar, Chennai, Tamil Nadu — 600017',
  '18, Radhakrishnan Salai, Mylapore, Chennai, Tamil Nadu — 600004',
  '156, Velachery Main Road, Velachery, Chennai, Tamil Nadu — 600042',
  '9, GST Road, Chromepet, Chennai, Tamil Nadu — 600044',
  '77, Nelson Manickam Road, Nungambakkam, Chennai, Tamil Nadu — 600034',
  '25, Poonamallee High Road, Kilpauk, Chennai, Tamil Nadu — 600010',
  '3/21, East Coast Road, Thiruvanmiyur, Chennai, Tamil Nadu — 600041',
  
];

const PATIENTS = [
  { id: 'P-1001', name: 'Arun Kumar', age: 45, mobile: '+91 98401 23456', address: CHENNAI_ADDRESSES[0], dept: 'cardiology', condition: 'Hypertension', status: 'active', lastVisit: '2026-05-22', avatar: 'Arun' },
  { id: 'P-1002', name: 'Lakshmi Priya', age: 32, mobile: '+91 97865 43210', address: CHENNAI_ADDRESSES[1], dept: 'pediatrics', condition: 'Asthma', status: 'active', lastVisit: '2026-05-23', avatar: 'Lakshmi' },
  { id: 'P-1003', name: 'Karthikeyan Murugan', age: 58, mobile: '+91 94440 11223', address: CHENNAI_ADDRESSES[2], dept: 'neurology', condition: 'Migraine', status: 'critical', lastVisit: '2026-05-24', avatar: 'Karthi' },
  { id: 'P-1004', name: 'Meenakshi Devi', age: 67, mobile: '+91 99625 88776', address: CHENNAI_ADDRESSES[3], dept: 'orthopedics', condition: 'Hip Replacement', status: 'active', lastVisit: '2026-05-21', avatar: 'Meenakshi' },
  { id: 'P-1005', name: 'Prakash Mohan', age: 41, mobile: '+91 95001 55667', address: CHENNAI_ADDRESSES[4], dept: 'cardiology', condition: 'Arrhythmia', status: 'active', lastVisit: '2026-05-20', avatar: 'Prakash' },
  { id: 'P-1006', name: 'Divya Elango', age: 29, mobile: '+91 89391 22334', address: CHENNAI_ADDRESSES[5], dept: 'pediatrics', condition: 'Allergies', status: 'discharged', lastVisit: '2026-05-15', avatar: 'Divya' },
  { id: 'P-1007', name: 'Anitha Rajan', age: 35, mobile: '+91 72001 44556', address: CHENNAI_ADDRESSES[6], dept: 'orthopedics', condition: 'ACL Tear', status: 'active', lastVisit: '2026-05-23', avatar: 'Anitha' },
  { id: 'P-1008', name: 'Senthil Ganesh', age: 52, mobile: '+91 98765 11009', address: CHENNAI_ADDRESSES[0], dept: 'neurology', condition: 'Stroke recovery', status: 'critical', lastVisit: '2026-05-24', avatar: 'Senthil' },
];

const APPOINTMENTS = [
  { id: 1, date: '2026-05-24', time: '09:00', patient: 'Arun Kumar', doctor: 'Dr. Karthik Subramanian', type: 'consultation', dept: 'Cardiology' },
  { id: 2, date: '2026-05-24', time: '09:30', patient: 'Lakshmi Priya', doctor: 'Dr. Priya Venkatesh', type: 'followup', dept: 'Pediatrics' },
  { id: 3, date: '2026-05-24', time: '10:00', patient: 'Karthikeyan Murugan', doctor: 'Dr. Murugan Swamy', type: 'emergency', dept: 'Neurology' },
  { id: 4, date: '2026-05-24', time: '11:00', patient: 'Meenakshi Devi', doctor: 'Dr. Lakshmi Kannan', type: 'consultation', dept: 'Orthopedics' },
  { id: 5, date: '2026-05-24', time: '14:00', patient: 'Prakash Mohan', doctor: 'Dr. Karthik Subramanian', type: 'followup', dept: 'Cardiology' },
  { id: 6, date: '2026-05-24', time: '15:30', patient: 'Anitha Rajan', doctor: 'Dr. Lakshmi Kannan', type: 'consultation', dept: 'Orthopedics' },
  { id: 7, date: '2026-05-25', time: '10:00', patient: 'Senthil Ganesh', doctor: 'Dr. Murugan Swamy', type: 'followup', dept: 'Neurology' },
  
];

const STAFF = [
  { id: 'S-01', name: 'Dr. Karthik Subramanian', role: 'Cardiologist', dept: 'Cardiology', onDuty: true, avatar: 'Karthik' },
  { id: 'S-02', name: 'Dr. Priya Venkatesh', role: 'Pediatrician', dept: 'Pediatrics', onDuty: true, avatar: 'PriyaV' },
  { id: 'S-03', name: 'Dr. Murugan Swamy', role: 'Neurologist', dept: 'Neurology', onDuty: true, avatar: 'Murugan' },
  { id: 'S-04', name: 'Dr. Lakshmi Kannan', role: 'Orthopedic Surgeon', dept: 'Orthopedics', onDuty: false, avatar: 'LakshmiK' },
  { id: 'S-05', name: 'Nurse Kavitha Raman', role: 'Head Nurse', dept: 'ICU', onDuty: true, avatar: 'Kavitha' },
  { id: 'S-06', name: 'Nurse Suresh Elango', role: 'ER Nurse', dept: 'Emergency', onDuty: true, avatar: 'Suresh' },
  { id: 'S-07', name: 'Dr. Ravi Shankar', role: 'General Physician', dept: 'General', onDuty: false, avatar: 'Ravi' },
  { id: 'S-08', name: 'Nurse Deepa Krishnan', role: 'Pediatric Nurse', dept: 'Pediatrics', onDuty: true, avatar: 'Deepa' },
];

const INVOICES = [
  { id: 'INV-2401', patient: 'Arun Kumar', service: 'Cardiology Consultation', amount: 2500, date: '2026-05-20', status: 'paid' },
  { id: 'INV-2402', patient: 'Lakshmi Priya', service: 'Lab Tests', amount: 1800, date: '2026-05-21', status: 'paid' },
  { id: 'INV-2403', patient: 'Karthikeyan Murugan', service: 'MRI Scan', amount: 18500, date: '2026-05-22', status: 'pending' },
  { id: 'INV-2404', patient: 'Meenakshi Devi', service: 'Surgery Preparation', amount: 125000, date: '2026-05-18', status: 'overdue' },
  { id: 'INV-2405', patient: 'Prakash Mohan', service: 'ECG & Monitoring', amount: 4200, date: '2026-05-23', status: 'pending' },
  { id: 'INV-2406', patient: 'Anitha Rajan', service: 'Physiotherapy Session', amount: 1500, date: '2026-05-24', status: 'paid' },
];

const DEPARTMENTS = [
  { name: 'Emergency', load: 92, color: '#ef4444' },
  { name: 'ICU', load: 87, color: '#f59e0b' },
  { name: 'Cardiology', load: 74, color: '#0d9488' },
  { name: 'Pediatrics', load: 58, color: '#0284c7' },
  { name: 'Orthopedics', load: 65, color: '#7c3aed' },
];

const ICU_VITALS = [
  { room: '201', patient: 'Karthikeyan Murugan', metrics: { hr: 88, bp: '142/90', spo2: 96, temp: 37.2 } },
  { room: '208', patient: 'Arun Kumar', metrics: { hr: 72, bp: '128/82', spo2: 98, temp: 36.9 } },
  { room: '212', patient: 'Meenakshi Devi', metrics: { hr: 76, bp: '130/84', spo2: 97, temp: 37.0 } },
];

const ACTIVITY_TYPES = [
  { type: 'admit', icon: '🏥', template: (n) => `Patient ${n} admitted to ICU` },
  { type: 'discharge', icon: '✅', template: (n) => `${n} discharged successfully` },
  { type: 'alert', icon: '⚠️', template: () => 'Critical vitals alert — Ward 204' },
  { type: 'appt', icon: '📅', template: (n) => `Appointment confirmed for ${n}` },
];

const REGISTER_SECRET_CODE = '12345';
