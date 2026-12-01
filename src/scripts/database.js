/**
 * Shift Report - Database Module
 * SQLite database operations using better-sqlite3
 */

const Database = require('better-sqlite3');
const path = require('path');
const fs = require('fs');

class ShiftReportDB {
    constructor(dbPath) {
        this.dbPath = dbPath;
        this.db = null;
    }

    /**
     * Initialize database connection and create tables
     */
    init() {
        // Ensure directory exists
        const dbDir = path.dirname(this.dbPath);
        if (!fs.existsSync(dbDir)) {
            fs.mkdirSync(dbDir, { recursive: true });
        }

        // Open database
        this.db = new Database(this.dbPath);

        // Enable foreign keys
        this.db.pragma('foreign_keys = ON');

        // Create tables
        this.createTables();

        console.log('[DB] Database initialized at:', this.dbPath);
        return true;
    }

    /**
     * Create all required tables
     */
    createTables() {
        // Reports table - stores all shift reports
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS reports (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                date TEXT NOT NULL,
                shift INTEGER NOT NULL,
                lead_tech TEXT NOT NULL,
                timestamp TEXT NOT NULL,
                report_hash TEXT UNIQUE,
                data_json TEXT NOT NULL,
                created_by TEXT,
                created_at TEXT DEFAULT (datetime('now', 'localtime')),
                synced_at TEXT,
                source_file TEXT,
                version TEXT DEFAULT 'v5',
                UNIQUE(date, shift, timestamp)
            )
        `);

        // Users table - stores user accounts
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL UNIQUE,
                role TEXT NOT NULL,
                pin_hash TEXT,
                created_at TEXT DEFAULT (datetime('now', 'localtime')),
                last_login TEXT,
                is_active INTEGER DEFAULT 1
            )
        `);

        // Audit log - tracks important actions
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS audit_log (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_name TEXT,
                action TEXT NOT NULL,
                details TEXT,
                timestamp TEXT DEFAULT (datetime('now', 'localtime'))
            )
        `);

        // Sync status - tracks file synchronization
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS sync_status (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                file_path TEXT NOT NULL UNIQUE,
                file_hash TEXT,
                synced_at TEXT DEFAULT (datetime('now', 'localtime')),
                status TEXT DEFAULT 'success',
                records_imported INTEGER DEFAULT 0
            )
        `);

        // Settings table - app settings
        this.db.exec(`
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at TEXT DEFAULT (datetime('now', 'localtime'))
            )
        `);

        // Create indexes for better performance
        this.db.exec(`
            CREATE INDEX IF NOT EXISTS idx_reports_date ON reports(date);
            CREATE INDEX IF NOT EXISTS idx_reports_hash ON reports(report_hash);
            CREATE INDEX IF NOT EXISTS idx_reports_created ON reports(created_at);
            CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_log(timestamp);
        `);

        console.log('[DB] Tables created/verified');
    }

    // =========================================================================
    // REPORT OPERATIONS
    // =========================================================================

    /**
     * Save a report to the database
     * @param {Object} reportData - Report data object
     * @returns {Object} - Result with id and status
     */
    saveReport(reportData) {
        const stmt = this.db.prepare(`
            INSERT OR REPLACE INTO reports
            (date, shift, lead_tech, timestamp, report_hash, data_json, created_by, source_file, version)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        try {
            const result = stmt.run(
                reportData.date,
                reportData.shift,
                reportData.leadTech,
                reportData.timestamp,
                reportData.reportHash || this.generateHash(reportData),
                JSON.stringify(reportData),
                reportData.createdBy || reportData.leadTech,
                reportData.sourceFile || null,
                'v5'
            );

            return { success: true, id: result.lastInsertRowid };
        } catch (error) {
            if (error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
                return { success: false, error: 'duplicate', message: 'Report already exists' };
            }
            throw error;
        }
    }

    /**
     * Get all reports
     * @returns {Array} - Array of report objects
     */
    getAllReports() {
        const stmt = this.db.prepare(`
            SELECT * FROM reports ORDER BY created_at DESC
        `);

        const rows = stmt.all();
        return rows.map(row => ({
            ...row,
            data: JSON.parse(row.data_json)
        }));
    }

    /**
     * Get reports within a date range (for analysis)
     * @param {number} days - Number of days to look back
     * @returns {Array} - Array of report objects
     */
    getReportsInRange(days) {
        const stmt = this.db.prepare(`
            SELECT * FROM reports
            WHERE created_at >= datetime('now', '-' || ? || ' days', 'localtime')
            ORDER BY created_at DESC
        `);

        const rows = stmt.all(days);
        return rows.map(row => ({
            ...row,
            data: JSON.parse(row.data_json)
        }));
    }

    /**
     * Get report by hash
     * @param {string} hash - Report hash
     * @returns {Object|null} - Report object or null
     */
    getReportByHash(hash) {
        const stmt = this.db.prepare(`
            SELECT * FROM reports WHERE report_hash = ?
        `);

        const row = stmt.get(hash);
        if (row) {
            return { ...row, data: JSON.parse(row.data_json) };
        }
        return null;
    }

    /**
     * Check if report exists by unique key
     * @param {string} date
     * @param {number} shift
     * @param {string} timestamp
     * @returns {boolean}
     */
    reportExists(date, shift, timestamp) {
        const stmt = this.db.prepare(`
            SELECT COUNT(*) as count FROM reports
            WHERE date = ? AND shift = ? AND timestamp = ?
        `);
        const result = stmt.get(date, shift, timestamp);
        return result.count > 0;
    }

    /**
     * Get report count
     * @returns {number}
     */
    getReportCount() {
        const stmt = this.db.prepare('SELECT COUNT(*) as count FROM reports');
        return stmt.get().count;
    }

    /**
     * Get date range of stored reports
     * @returns {Object} - { oldest, newest }
     */
    getDateRange() {
        const stmt = this.db.prepare(`
            SELECT MIN(date) as oldest, MAX(date) as newest FROM reports
        `);
        return stmt.get();
    }

    /**
     * Delete old reports
     * @param {number} daysToKeep - Keep reports from last N days
     * @returns {number} - Number of deleted reports
     */
    deleteOldReports(daysToKeep) {
        const stmt = this.db.prepare(`
            DELETE FROM reports
            WHERE created_at < datetime('now', '-' || ? || ' days', 'localtime')
        `);
        const result = stmt.run(daysToKeep);
        return result.changes;
    }

    // =========================================================================
    // USER OPERATIONS
    // =========================================================================

    /**
     * Get all users
     * @returns {Array}
     */
    getAllUsers() {
        const stmt = this.db.prepare(`
            SELECT id, name, role, last_login, is_active FROM users
            WHERE is_active = 1
            ORDER BY
                CASE role
                    WHEN 'supervisor' THEN 1
                    WHEN 'team_lead_admin' THEN 2
                    WHEN 'team_lead' THEN 3
                    WHEN 'technician' THEN 4
                END
        `);
        return stmt.all();
    }

    /**
     * Get user by name
     * @param {string} name
     * @returns {Object|null}
     */
    getUserByName(name) {
        const stmt = this.db.prepare(`
            SELECT * FROM users WHERE name = ? AND is_active = 1
        `);
        return stmt.get(name);
    }

    /**
     * Create or update user
     * @param {Object} userData
     * @returns {Object}
     */
    saveUser(userData) {
        const stmt = this.db.prepare(`
            INSERT OR REPLACE INTO users (name, role, pin_hash, is_active)
            VALUES (?, ?, ?, 1)
        `);
        const result = stmt.run(userData.name, userData.role, userData.pinHash || null);
        return { success: true, id: result.lastInsertRowid };
    }

    /**
     * Update user PIN
     * @param {string} name
     * @param {string} pinHash
     * @returns {boolean}
     */
    updateUserPin(name, pinHash) {
        const stmt = this.db.prepare(`
            UPDATE users SET pin_hash = ? WHERE name = ?
        `);
        const result = stmt.run(pinHash, name);
        return result.changes > 0;
    }

    /**
     * Update user last login
     * @param {string} name
     */
    updateLastLogin(name) {
        const stmt = this.db.prepare(`
            UPDATE users SET last_login = datetime('now', 'localtime') WHERE name = ?
        `);
        stmt.run(name);
    }

    /**
     * Initialize default users from config
     * @param {Array} defaultUsers
     */
    initDefaultUsers(defaultUsers) {
        const existing = this.getAllUsers();
        const existingNames = existing.map(u => u.name);

        for (const user of defaultUsers) {
            if (!existingNames.includes(user.name)) {
                this.saveUser({
                    name: user.name,
                    role: user.role,
                    pinHash: user.defaultPin ? this.hashPin(user.defaultPin) : null
                });
                console.log('[DB] Created default user:', user.name);
            }
        }
    }

    /**
     * Simple PIN hash (for demo - in production use bcrypt)
     * @param {string} pin
     * @returns {string}
     */
    hashPin(pin) {
        // Simple hash for demo - replace with bcrypt in production
        let hash = 0;
        for (let i = 0; i < pin.length; i++) {
            const char = pin.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash;
        }
        return Math.abs(hash).toString(16).padStart(8, '0');
    }

    /**
     * Verify PIN
     * @param {string} name
     * @param {string} pin
     * @returns {boolean}
     */
    verifyPin(name, pin) {
        const user = this.getUserByName(name);
        if (!user || !user.pin_hash) return false;
        return user.pin_hash === this.hashPin(pin);
    }

    // =========================================================================
    // AUDIT LOG OPERATIONS
    // =========================================================================

    /**
     * Log an action
     * @param {string} userName
     * @param {string} action
     * @param {string} details
     */
    logAction(userName, action, details = null) {
        const stmt = this.db.prepare(`
            INSERT INTO audit_log (user_name, action, details)
            VALUES (?, ?, ?)
        `);
        stmt.run(userName, action, details);
    }

    /**
     * Get audit log
     * @param {number} limit
     * @returns {Array}
     */
    getAuditLog(limit = 100) {
        const stmt = this.db.prepare(`
            SELECT * FROM audit_log
            ORDER BY timestamp DESC
            LIMIT ?
        `);
        return stmt.all(limit);
    }

    // =========================================================================
    // SYNC STATUS OPERATIONS
    // =========================================================================

    /**
     * Record file sync
     * @param {string} filePath
     * @param {string} fileHash
     * @param {number} recordsImported
     * @param {string} status
     */
    recordSync(filePath, fileHash, recordsImported, status = 'success') {
        const stmt = this.db.prepare(`
            INSERT OR REPLACE INTO sync_status (file_path, file_hash, records_imported, status, synced_at)
            VALUES (?, ?, ?, ?, datetime('now', 'localtime'))
        `);
        stmt.run(filePath, fileHash, recordsImported, status);
    }

    /**
     * Check if file was already synced
     * @param {string} filePath
     * @param {string} fileHash
     * @returns {boolean}
     */
    isFileSynced(filePath, fileHash) {
        const stmt = this.db.prepare(`
            SELECT COUNT(*) as count FROM sync_status
            WHERE file_path = ? AND file_hash = ? AND status = 'success'
        `);
        return stmt.get(filePath, fileHash).count > 0;
    }

    /**
     * Get sync status
     * @returns {Array}
     */
    getSyncStatus() {
        const stmt = this.db.prepare(`
            SELECT * FROM sync_status ORDER BY synced_at DESC LIMIT 50
        `);
        return stmt.all();
    }

    // =========================================================================
    // SETTINGS OPERATIONS
    // =========================================================================

    /**
     * Get setting value
     * @param {string} key
     * @param {*} defaultValue
     * @returns {*}
     */
    getSetting(key, defaultValue = null) {
        const stmt = this.db.prepare('SELECT value FROM settings WHERE key = ?');
        const row = stmt.get(key);
        if (row) {
            try {
                return JSON.parse(row.value);
            } catch {
                return row.value;
            }
        }
        return defaultValue;
    }

    /**
     * Set setting value
     * @param {string} key
     * @param {*} value
     */
    setSetting(key, value) {
        const stmt = this.db.prepare(`
            INSERT OR REPLACE INTO settings (key, value, updated_at)
            VALUES (?, ?, datetime('now', 'localtime'))
        `);
        stmt.run(key, JSON.stringify(value));
    }

    // =========================================================================
    // UTILITY OPERATIONS
    // =========================================================================

    /**
     * Generate simple hash for report
     * @param {Object} data
     * @returns {string}
     */
    generateHash(data) {
        const str = JSON.stringify(data);
        let hash = 0;
        for (let i = 0; i < str.length; i++) {
            const char = str.charCodeAt(i);
            hash = ((hash << 5) - hash) + char;
            hash = hash & hash;
        }
        return Math.abs(hash).toString(16).toUpperCase().padStart(8, '0');
    }

    /**
     * Import reports from JSON array
     * @param {Array} reports
     * @returns {Object} - { imported, skipped, errors }
     */
    importReports(reports) {
        let imported = 0, skipped = 0, errors = 0;

        const insertStmt = this.db.prepare(`
            INSERT OR IGNORE INTO reports
            (date, shift, lead_tech, timestamp, report_hash, data_json, created_by, source_file, version)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        const transaction = this.db.transaction((reports) => {
            for (const report of reports) {
                try {
                    const hash = report.reportHash || this.generateHash(report);
                    const result = insertStmt.run(
                        report.date,
                        report.shift,
                        report.leadTech,
                        report.timestamp,
                        hash,
                        JSON.stringify(report),
                        report.createdBy || report.leadTech,
                        report.sourceFile || null,
                        'v5'
                    );

                    if (result.changes > 0) {
                        imported++;
                    } else {
                        skipped++;
                    }
                } catch (e) {
                    console.error('[DB] Import error:', e.message);
                    errors++;
                }
            }
        });

        transaction(reports);

        return { imported, skipped, errors };
    }

    /**
     * Export all reports as array
     * @returns {Array}
     */
    exportReports() {
        const reports = this.getAllReports();
        return reports.map(r => r.data);
    }

    /**
     * Get database stats
     * @returns {Object}
     */
    getStats() {
        const reportCount = this.getReportCount();
        const dateRange = this.getDateRange();

        // Count issues (lines with data)
        let totalIssues = 0;
        const reports = this.getAllReports();
        reports.forEach(r => {
            if (r.data && r.data.lines) {
                r.data.lines.forEach(l => {
                    if (l.problem || parseFloat(l.downtime) > 0 || l.machineNumber) {
                        totalIssues++;
                    }
                });
            }
        });

        return {
            reportCount,
            dateRange,
            totalIssues
        };
    }

    /**
     * Close database connection
     */
    close() {
        if (this.db) {
            this.db.close();
            console.log('[DB] Database closed');
        }
    }
}

module.exports = ShiftReportDB;
