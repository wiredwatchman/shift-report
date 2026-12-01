/**
 * Shift Report - File System Module
 * Handles file operations, folder sync, and exports
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

class FileSystemManager {
    constructor(config) {
        this.config = config;
        this.environment = config.environment || 'development';
        this.paths = this.resolvePaths();
    }

    /**
     * Resolve paths based on environment
     */
    resolvePaths() {
        const envPaths = this.config.paths[this.environment];
        const resolved = {};

        for (const [key, value] of Object.entries(envPaths)) {
            resolved[key] = this.expandPath(value);
        }

        return resolved;
    }

    /**
     * Expand environment variables in path
     * @param {string} p
     * @returns {string}
     */
    expandPath(p) {
        return p.replace(/%([^%]+)%/g, (_, envVar) => {
            return process.env[envVar] || '';
        });
    }

    /**
     * Initialize all required folders
     */
    initFolders() {
        const foldersToCreate = [
            this.paths.sharedDrive,
            this.paths.historyFolder,
            this.paths.backupFolder,
            this.paths.exportFolder
        ];

        for (const folder of foldersToCreate) {
            if (!fs.existsSync(folder)) {
                try {
                    fs.mkdirSync(folder, { recursive: true });
                    console.log('[FS] Created folder:', folder);
                } catch (error) {
                    console.error('[FS] Failed to create folder:', folder, error.message);
                }
            }
        }

        return this.checkFolderAccess();
    }

    /**
     * Check if folders are accessible
     * @returns {Object} - Status for each folder
     */
    checkFolderAccess() {
        const status = {};

        for (const [key, folder] of Object.entries(this.paths)) {
            try {
                fs.accessSync(folder, fs.constants.R_OK | fs.constants.W_OK);
                status[key] = { accessible: true, path: folder };
            } catch (error) {
                status[key] = { accessible: false, path: folder, error: error.message };
            }
        }

        return status;
    }

    /**
     * Check if shared drive is available
     * @returns {boolean}
     */
    isSharedDriveAvailable() {
        try {
            fs.accessSync(this.paths.sharedDrive, fs.constants.R_OK | fs.constants.W_OK);
            return true;
        } catch {
            return false;
        }
    }

    // =========================================================================
    // HISTORY FILE OPERATIONS
    // =========================================================================

    /**
     * Get all history JSON files from folder
     * @returns {Array} - Array of file info objects
     */
    getHistoryFiles() {
        const files = [];

        try {
            const entries = fs.readdirSync(this.paths.historyFolder);

            for (const entry of entries) {
                if (entry.endsWith('.json') && entry.includes('History')) {
                    const filePath = path.join(this.paths.historyFolder, entry);
                    const stats = fs.statSync(filePath);

                    files.push({
                        name: entry,
                        path: filePath,
                        size: stats.size,
                        modified: stats.mtime,
                        hash: this.getFileHash(filePath)
                    });
                }
            }
        } catch (error) {
            console.error('[FS] Error reading history folder:', error.message);
        }

        return files.sort((a, b) => b.modified - a.modified);
    }

    /**
     * Read and parse a history JSON file
     * @param {string} filePath
     * @returns {Object|null}
     */
    readHistoryFile(filePath) {
        try {
            const content = fs.readFileSync(filePath, 'utf8');
            return JSON.parse(content);
        } catch (error) {
            console.error('[FS] Error reading history file:', filePath, error.message);
            return null;
        }
    }

    /**
     * Save history to JSON file
     * @param {Array} reports - Array of report objects
     * @param {string} exportedBy - User who exported
     * @returns {Object} - Result with file path
     */
    saveHistoryFile(reports, exportedBy = 'System') {
        const dateStr = new Date().toISOString().split('T')[0];
        const filename = `ShiftReportHistory_${dateStr}.json`;
        const filePath = path.join(this.paths.historyFolder, filename);

        const exportData = {
            exportDate: new Date().toISOString(),
            version: '5.0',
            exportedBy: exportedBy,
            totalReports: reports.length,
            reports: reports
        };

        try {
            fs.writeFileSync(filePath, JSON.stringify(exportData, null, 2), 'utf8');
            console.log('[FS] Saved history file:', filePath);
            return { success: true, path: filePath, filename };
        } catch (error) {
            console.error('[FS] Error saving history file:', error.message);
            return { success: false, error: error.message };
        }
    }

    /**
     * Get MD5 hash of file for duplicate detection
     * @param {string} filePath
     * @returns {string}
     */
    getFileHash(filePath) {
        try {
            const content = fs.readFileSync(filePath);
            return crypto.createHash('md5').update(content).digest('hex');
        } catch {
            return '';
        }
    }

    // =========================================================================
    // BACKUP OPERATIONS
    // =========================================================================

    /**
     * Create a backup of current data
     * @param {Array} reports
     * @returns {Object}
     */
    createBackup(reports) {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
        const filename = `BACKUP_${timestamp}.json`;
        const filePath = path.join(this.paths.backupFolder, filename);

        const backupData = {
            backupDate: new Date().toISOString(),
            version: '5.0',
            totalReports: reports.length,
            reports: reports
        };

        try {
            fs.writeFileSync(filePath, JSON.stringify(backupData, null, 2), 'utf8');
            console.log('[FS] Created backup:', filePath);

            // Clean old backups (keep last 10)
            this.cleanOldBackups(10);

            return { success: true, path: filePath, filename };
        } catch (error) {
            console.error('[FS] Backup error:', error.message);
            return { success: false, error: error.message };
        }
    }

    /**
     * Clean old backup files
     * @param {number} keepCount - Number of backups to keep
     */
    cleanOldBackups(keepCount = 10) {
        try {
            const files = fs.readdirSync(this.paths.backupFolder)
                .filter(f => f.startsWith('BACKUP_') && f.endsWith('.json'))
                .map(f => ({
                    name: f,
                    path: path.join(this.paths.backupFolder, f),
                    mtime: fs.statSync(path.join(this.paths.backupFolder, f)).mtime
                }))
                .sort((a, b) => b.mtime - a.mtime);

            // Delete files beyond keepCount
            for (let i = keepCount; i < files.length; i++) {
                fs.unlinkSync(files[i].path);
                console.log('[FS] Deleted old backup:', files[i].name);
            }
        } catch (error) {
            console.error('[FS] Error cleaning backups:', error.message);
        }
    }

    // =========================================================================
    // EXPORT OPERATIONS
    // =========================================================================

    /**
     * Get export file path
     * @param {string} filename
     * @returns {string}
     */
    getExportPath(filename) {
        return path.join(this.paths.exportFolder, filename);
    }

    /**
     * Save export file (Excel, PDF, etc.)
     * @param {string} filename
     * @param {Buffer|string} content
     * @returns {Object}
     */
    saveExportFile(filename, content) {
        const filePath = this.getExportPath(filename);

        try {
            fs.writeFileSync(filePath, content);
            console.log('[FS] Saved export:', filePath);
            return { success: true, path: filePath, filename };
        } catch (error) {
            console.error('[FS] Export error:', error.message);
            return { success: false, error: error.message };
        }
    }

    /**
     * Open folder in file explorer
     * @param {string} folderPath
     */
    openInExplorer(folderPath) {
        const { shell } = require('electron');
        shell.openPath(folderPath);
    }

    // =========================================================================
    // FILE WATCHER (for auto-sync)
    // =========================================================================

    /**
     * Watch history folder for changes
     * @param {Function} callback - Called when files change
     * @returns {fs.FSWatcher}
     */
    watchHistoryFolder(callback) {
        try {
            const watcher = fs.watch(this.paths.historyFolder, (eventType, filename) => {
                if (filename && filename.endsWith('.json') && filename.includes('History')) {
                    console.log('[FS] File change detected:', filename, eventType);
                    callback(eventType, filename);
                }
            });

            console.log('[FS] Watching history folder:', this.paths.historyFolder);
            return watcher;
        } catch (error) {
            console.error('[FS] Watch error:', error.message);
            return null;
        }
    }

    // =========================================================================
    // UTILITY
    // =========================================================================

    /**
     * Get folder stats
     * @returns {Object}
     */
    getFolderStats() {
        const stats = {
            historyFiles: 0,
            backupFiles: 0,
            exportFiles: 0,
            totalSize: 0
        };

        try {
            // History files
            const historyFiles = fs.readdirSync(this.paths.historyFolder);
            stats.historyFiles = historyFiles.filter(f => f.endsWith('.json')).length;

            // Backup files
            const backupFiles = fs.readdirSync(this.paths.backupFolder);
            stats.backupFiles = backupFiles.filter(f => f.endsWith('.json')).length;

            // Export files
            const exportFiles = fs.readdirSync(this.paths.exportFolder);
            stats.exportFiles = exportFiles.length;

        } catch (error) {
            console.error('[FS] Stats error:', error.message);
        }

        return stats;
    }

    /**
     * Get current paths
     * @returns {Object}
     */
    getPaths() {
        return { ...this.paths, environment: this.environment };
    }
}

module.exports = FileSystemManager;
