# VCare — Healthcare Admin Dashboard

A modern, responsive healthcare administration dashboard built with HTML, CSS, and vanilla JavaScript.

## Features

- **6 pages**: Dashboard, Patients, Appointments, Staff, Billing, Analytics
- **Real-time simulation**: Live clock, KPI updates, vitals monitor, notifications
- **Dark mode** with saved preference
- **Mobile responsive** sidebar and card layouts
- **Charts** via Chart.js (admissions, revenue, departments, appointment types)
- **Interactive calendar** for appointments
- **Search** patients globally (⌘K / Ctrl+K)
- **Modals** for add patient, appointment, staff, invoice

## Color Palette

| Role      | Color   |
|-----------|---------|
| Primary   | Teal `#0d9488` |
| Secondary | Sky `#0284c7` |
| Accent    | Violet `#7c3aed` |
| Success   | Emerald `#10b981` |
| Warning   | Amber `#f59e0b` |
| Danger    | Red `#ef4444` |

## Firebase (real-time database)

All CRUD actions sync to **Cloud Firestore** when configured. See **[FIREBASE_SETUP.md](FIREBASE_SETUP.md)** for step-by-step setup.

Without Firebase config, the app runs in **local mode** (data in `localStorage`, still fully functional).

## Run locally

```bash
cd healthcare-dashboard
npx serve .
```

Then visit `http://localhost:3000` (or the port shown).

## Structure

```
healthcare-dashboard/
├── index.html
├── css/styles.css
├── js/
│   ├── data.js    # Mock data
│   └── app.js     # App logic
└── README.md
```
