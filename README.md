# Maintenance Shift Report

## Desktop Application (Electron)

A standalone desktop application for tracking maintenance shift reports, downtime analysis, and leadership reporting.

---

## Features

### Core Functionality
- **Shift Report Entry**: Track downtime by department, line, and machine
- **Excel Export**: Frozen headers, conditional formatting, department totals
- **PDF Reports**: Team downtime report + confidential leadership report
- **History Analysis**: Severity scoring (🔴🟡🟢) for recurring issues
- **Keyword Clustering**: Fuzzy matching to identify problem patterns

### Desktop App Features
- **Direct File Saving**: Save directly to network or local folders
- **Auto-Sync**: Automatically load history from a shared folder
- **Role-Based Access**: Supervisor, Team Lead, and Technician levels
- **Offline-First**: Works without a network connection and syncs when one is available
- **System Tray**: Minimize to tray, shift-end reminders

---

## User Roles

| Role | Default Account | Permissions |
|------|-----------------|-------------|
| Supervisor | Supervisor | Full access, user management |
| Team Lead (Admin) | General User | Full access (supervisor equivalent) |
| Team Lead | Team Lead | Full access except user management |
| Technician | (configurable) | Data entry, team PDF/Excel only |

Default PINs are `0000` and must be changed on first login.

---

## File Locations

### Production (example)
```
M:\ShiftReports\                  # Shared network drive
├── history\                      # ShiftReportHistory_*.json files
├── backups\                      # Auto-backups
└── exports\                      # Generated reports
```

### Development / Testing
```
C:\ShiftReport\                   # Local test folder
├── data\                         # History JSON files
├── backups\                      # Auto-backups
└── exports\                      # Generated reports
```

### Application Data
```
%APPDATA%\ShiftReport\            # App data folder
└── reports.db                    # SQLite database
```

Paths are set in `config/default-settings.json`.

---

## Installation

### For Development
```bash
# Clone the repository
git clone <your-repo-url>
cd shift-report

# Install dependencies
npm install

# Rebuild the SQLite native module for Electron
npm run rebuild

# Run in development mode
npm start

# Build installer (Windows)
npm run build:win
```

### For End Users
1. Run `ShiftReport_Setup.exe`
2. Follow the installation wizard
3. Launch from the desktop shortcut

---

## Quick Start Guide

### First Time Setup
1. Launch the application
2. Select your name from the user list
3. Enter PIN (default: `0000`) and change it immediately
4. Configure settings if needed

### Start of Shift
1. Open the application and log in with your PIN
2. The app auto-loads history from the shared folder
3. Begin entering shift data

### End of Shift
1. Complete all entries
2. Fill in leadership notes (Team Lead / Supervisor)
3. Click "Check History" to include the manifest (optional)
4. Select an export format
5. Click "Generate Report"
6. Reports auto-save to the shared folder

---

## Settings

Access via **Data Management > ⚙️ Settings**

| Setting | Default | Description |
|---------|---------|-------------|
| High Severity Threshold | 5 | Occurrences for 🔴 HIGH |
| Medium Severity Threshold | 3 | Occurrences for 🟡 MEDIUM |
| Analysis Window | 30 days | Lookback period for patterns |
| Downtime Alert | 2 hours | Highlight threshold |
| Auto-Sync Interval | 5 minutes | Check for new files |

---

## Report Types

### Excel (.xlsx)
- All departments with color coding
- Frozen header row
- Conditional formatting (red for high downtime)
- Department subtotals and grand total
- Parts / Follow-up / PM sections
- Audit hash footer

### Team PDF
- Downtime data only
- Printable format
- No leadership section

### Leadership PDF
- **CONFIDENTIAL**
- Includes leadership notes
- History manifest with severity

---

## Security

- PIN-protected login (hashed PINs, stored locally)
- Role-based UI (technicians cannot see leadership data)
- Audit logging of sensitive actions
- Report hash for tamper detection
- Data stays on local/network drives (no cloud)

> **Note:** The PIN hash in `src/scripts/database.js` is a simple demonstration hash. Replace it with bcrypt or a similar salted hash before any production use.

---

## Project Layout

```
shift-report/
├── main.js                       # Electron main process, IPC handlers
├── preload.js                    # Secure bridge to the renderer
├── package.json
├── config/
│   ├── default-settings.json     # Paths, thresholds, sync, security settings
│   └── roles.json                # Roles, permissions, default users
└── src/
    ├── index.html                # Renderer UI (form, analysis, exports)
    ├── assets/                   # Put icon.ico here (not included)
    └── scripts/
        ├── database.js           # SQLite operations (better-sqlite3)
        ├── fileSystem.js         # Shared-folder I/O, backups, exports
        └── syncManager.js        # Background import of history files
```

---

## Troubleshooting

### "Cannot connect to shared folder"
- Check the network connection
- Verify the folder path in the settings
- The app keeps working offline and syncs later

### "Duplicate reports detected"
- Normal when multiple computers sync
- Duplicates are skipped automatically

### "Report won't generate"
- Make sure a shift is selected
- Check for JavaScript errors (Ctrl+Shift+I)
- Restart the application

---

## Version History

| Version | Changes |
|---------|---------|
| v5.0 | Electron desktop app, role-based access, auto-sync |
| v4.0 | Severity scoring, Excel improvements, configurable thresholds |
| v3.0 | History manifest, fuzzy matching, leadership PDF |
| v2.0 | Excel/PDF generation, department colors |
| v1.0 | Initial HTML form |

---

## License

Choose a license before publishing. The package is currently marked `UNLICENSED`, which means no one may reuse or modify the code without permission.
