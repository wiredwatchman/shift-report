/**
 * Shift Report - Electron Main Process
 * Version 5.0 - Phase 2: Database & File System
 */

const { app, BrowserWindow, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');

// Import our modules
const ShiftReportDB = require('./src/scripts/database');
const FileSystemManager = require('./src/scripts/fileSystem');
const SyncManager = require('./src/scripts/syncManager');

// Global references
let mainWindow = null;
let db = null;
let fileSystem = null;
let syncManager = null;
let config = null;

// ============================================================================
// CONFIGURATION
// ============================================================================

function loadConfig() {
    const configPath = path.join(__dirname, 'config', 'default-settings.json');
    const rolesPath = path.join(__dirname, 'config', 'roles.json');

    try {
        config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
        const roles = JSON.parse(fs.readFileSync(rolesPath, 'utf8'));
        config.roles = roles.roles;
        config.defaultUsers = roles.defaultUsers;
        console.log('[MAIN] Config loaded, environment:', config.environment);
    } catch (error) {
        console.error('[MAIN] Error loading config:', error.message);
        // Use defaults
        config = {
            environment: 'development',
            paths: {
                development: {
                    sharedDrive: 'C:\\ShiftReport\\',
                    historyFolder: 'C:\\ShiftReport\\data\\',
                    backupFolder: 'C:\\ShiftReport\\backups\\',
                    exportFolder: 'C:\\ShiftReport\\exports\\'
                }
            },
            sync: {
                enabled: true,
                autoSyncOnStartup: true,
                syncIntervalMinutes: 5
            },
            thresholds: {
                severityHigh: 5,
                severityMedium: 3,
                analysisWindowDays: 30,
                downtimeAlertHours: 2
            },
            defaultUsers: []
        };
    }

    return config;
}

// ============================================================================
// INITIALIZATION
// ============================================================================

function initializeServices() {
    console.log('[MAIN] Initializing services...');

    // Initialize file system manager
    fileSystem = new FileSystemManager(config);
    const folderStatus = fileSystem.initFolders();
    console.log('[MAIN] Folder status:', folderStatus);

    // Initialize database
    const appDataPath = app.getPath('userData');
    const dbPath = path.join(appDataPath, 'reports.db');
    db = new ShiftReportDB(dbPath);
    db.init();

    // Initialize default users
    if (config.defaultUsers && config.defaultUsers.length > 0) {
        db.initDefaultUsers(config.defaultUsers);
    }

    // Initialize sync manager
    syncManager = new SyncManager(db, fileSystem, config);
    syncManager.start();

    console.log('[MAIN] Services initialized');
}

// ============================================================================
// WINDOW CREATION
// ============================================================================

function createWindow() {
    mainWindow = new BrowserWindow({
        width: 1600,
        height: 1000,
        minWidth: 1200,
        minHeight: 800,
        icon: path.join(__dirname, 'src', 'assets', 'icon.ico'),
        webPreferences: {
            preload: path.join(__dirname, 'preload.js'),
            contextIsolation: true,
            nodeIntegration: false
        },
        title: 'Shift Report v5.0',
        show: false
    });

    mainWindow.loadFile(path.join(__dirname, 'src', 'index.html'));

    // Show when ready
    mainWindow.once('ready-to-show', () => {
        mainWindow.show();
    });

    // Open DevTools in development
    if (process.env.NODE_ENV === 'development' || config?.environment === 'development') {
        mainWindow.webContents.openDevTools();
    }

    mainWindow.on('closed', () => {
        mainWindow = null;
    });
}

// ============================================================================
// IPC HANDLERS - DATABASE OPERATIONS
// ============================================================================

// Save a report
ipcMain.handle('db:saveReport', async (event, reportData) => {
    try {
        const result = db.saveReport(reportData);
        if (result.success) {
            db.logAction(reportData.leadTech, 'SAVE_REPORT',
                `Saved report for ${reportData.date} Shift ${reportData.shift}`);
        }
        return result;
    } catch (error) {
        console.error('[IPC] db:saveReport error:', error);
        return { success: false, error: error.message };
    }
});

// Get all reports
ipcMain.handle('db:getAllReports', async () => {
    try {
        return db.getAllReports();
    } catch (error) {
        console.error('[IPC] db:getAllReports error:', error);
        return [];
    }
});

// Get reports in date range
ipcMain.handle('db:getReportsInRange', async (event, days) => {
    try {
        return db.getReportsInRange(days);
    } catch (error) {
        console.error('[IPC] db:getReportsInRange error:', error);
        return [];
    }
});

// Get database stats
ipcMain.handle('db:getStats', async () => {
    try {
        return db.getStats();
    } catch (error) {
        console.error('[IPC] db:getStats error:', error);
        return { reportCount: 0, dateRange: {}, totalIssues: 0 };
    }
});

// Import reports from JSON
ipcMain.handle('db:importReports', async (event, reports) => {
    try {
        return db.importReports(reports);
    } catch (error) {
        console.error('[IPC] db:importReports error:', error);
        return { imported: 0, skipped: 0, errors: 1 };
    }
});

// Export all reports
ipcMain.handle('db:exportReports', async () => {
    try {
        return db.exportReports();
    } catch (error) {
        console.error('[IPC] db:exportReports error:', error);
        return [];
    }
});

// ============================================================================
// IPC HANDLERS - USER OPERATIONS
// ============================================================================

// Get all users
ipcMain.handle('users:getAll', async () => {
    try {
        return db.getAllUsers();
    } catch (error) {
        console.error('[IPC] users:getAll error:', error);
        return [];
    }
});

// Verify PIN
ipcMain.handle('users:verifyPin', async (event, name, pin) => {
    try {
        const valid = db.verifyPin(name, pin);
        if (valid) {
            db.updateLastLogin(name);
            db.logAction(name, 'LOGIN', 'Successful login');
        }
        return valid;
    } catch (error) {
        console.error('[IPC] users:verifyPin error:', error);
        return false;
    }
});

// Update PIN
ipcMain.handle('users:updatePin', async (event, name, newPin) => {
    try {
        const pinHash = db.hashPin(newPin);
        const result = db.updateUserPin(name, pinHash);
        if (result) {
            db.logAction(name, 'CHANGE_PIN', 'PIN updated');
        }
        return result;
    } catch (error) {
        console.error('[IPC] users:updatePin error:', error);
        return false;
    }
});

// Get user role
ipcMain.handle('users:getRole', async (event, name) => {
    try {
        const user = db.getUserByName(name);
        if (user) {
            return {
                role: user.role,
                permissions: config.roles[user.role]?.permissions || []
            };
        }
        return null;
    } catch (error) {
        console.error('[IPC] users:getRole error:', error);
        return null;
    }
});

// ============================================================================
// IPC HANDLERS - FILE SYSTEM OPERATIONS
// ============================================================================

// Get folder paths
ipcMain.handle('fs:getPaths', async () => {
    return fileSystem.getPaths();
});

// Check folder access
ipcMain.handle('fs:checkAccess', async () => {
    return fileSystem.checkFolderAccess();
});

// Get history files
ipcMain.handle('fs:getHistoryFiles', async () => {
    return fileSystem.getHistoryFiles();
});

// Save history file
ipcMain.handle('fs:saveHistory', async (event, exportedBy) => {
    try {
        const reports = db.exportReports();
        return fileSystem.saveHistoryFile(reports, exportedBy);
    } catch (error) {
        console.error('[IPC] fs:saveHistory error:', error);
        return { success: false, error: error.message };
    }
});

// Save export file (Excel, PDF buffer)
ipcMain.handle('fs:saveExport', async (event, filename, buffer) => {
    try {
        // buffer comes as ArrayBuffer, convert to Node Buffer
        const nodeBuffer = Buffer.from(buffer);
        return fileSystem.saveExportFile(filename, nodeBuffer);
    } catch (error) {
        console.error('[IPC] fs:saveExport error:', error);
        return { success: false, error: error.message };
    }
});

// Open folder in explorer
ipcMain.handle('fs:openFolder', async (event, folderKey) => {
    try {
        const paths = fileSystem.getPaths();
        const folderPath = paths[folderKey] || paths.exportFolder;
        shell.openPath(folderPath);
        return { success: true };
    } catch (error) {
        console.error('[IPC] fs:openFolder error:', error);
        return { success: false, error: error.message };
    }
});

// Get folder stats
ipcMain.handle('fs:getStats', async () => {
    return fileSystem.getFolderStats();
});

// Show save dialog
ipcMain.handle('fs:showSaveDialog', async (event, options) => {
    const result = await dialog.showSaveDialog(mainWindow, {
        defaultPath: path.join(fileSystem.getPaths().exportFolder, options.defaultName || 'report'),
        filters: options.filters || [
            { name: 'All Files', extensions: ['*'] }
        ]
    });
    return result;
});

// Show open dialog
ipcMain.handle('fs:showOpenDialog', async (event, options) => {
    const result = await dialog.showOpenDialog(mainWindow, {
        defaultPath: fileSystem.getPaths().historyFolder,
        filters: options.filters || [
            { name: 'JSON Files', extensions: ['json'] }
        ],
        properties: ['openFile', 'multiSelections']
    });
    return result;
});

// Read file
ipcMain.handle('fs:readFile', async (event, filePath) => {
    try {
        const content = fs.readFileSync(filePath, 'utf8');
        return { success: true, content };
    } catch (error) {
        return { success: false, error: error.message };
    }
});

// ============================================================================
// IPC HANDLERS - SYNC OPERATIONS
// ============================================================================

// Trigger manual sync
ipcMain.handle('sync:trigger', async () => {
    return await syncManager.triggerSync();
});

// Get sync status
ipcMain.handle('sync:getStatus', async () => {
    return syncManager.getStatus();
});

// Force full sync
ipcMain.handle('sync:forceSync', async () => {
    return await syncManager.forceFullSync();
});

// Export to shared folder
ipcMain.handle('sync:exportToFolder', async (event, exportedBy) => {
    return await syncManager.syncToFolder(exportedBy);
});

// ============================================================================
// IPC HANDLERS - CONFIG & SETTINGS
// ============================================================================

// Get config
ipcMain.handle('config:get', async () => {
    return {
        environment: config.environment,
        thresholds: config.thresholds,
        departments: config.departments,
        version: config.version
    };
});

// Get/Set settings from DB
ipcMain.handle('settings:get', async (event, key, defaultValue) => {
    return db.getSetting(key, defaultValue);
});

ipcMain.handle('settings:set', async (event, key, value) => {
    db.setSetting(key, value);
    return true;
});

// ============================================================================
// IPC HANDLERS - AUDIT LOG
// ============================================================================

ipcMain.handle('audit:log', async (event, userName, action, details) => {
    db.logAction(userName, action, details);
    return true;
});

ipcMain.handle('audit:getLog', async (event, limit) => {
    return db.getAuditLog(limit || 100);
});

// ============================================================================
// APP LIFECYCLE
// ============================================================================

app.whenReady().then(() => {
    loadConfig();
    initializeServices();
    createWindow();

    app.on('activate', () => {
        if (BrowserWindow.getAllWindows().length === 0) {
            createWindow();
        }
    });
});

app.on('window-all-closed', () => {
    // Cleanup
    if (syncManager) syncManager.stop();
    if (db) db.close();

    if (process.platform !== 'darwin') {
        app.quit();
    }
});

app.on('before-quit', () => {
    // Final cleanup
    if (syncManager) syncManager.stop();
    if (db) db.close();
});

// ============================================================================
// ERROR HANDLING
// ============================================================================

process.on('uncaughtException', (error) => {
    console.error('[MAIN] Uncaught Exception:', error);
    if (db) {
        db.logAction('System', 'ERROR', error.message);
    }
});

process.on('unhandledRejection', (reason, promise) => {
    console.error('[MAIN] Unhandled Rejection:', reason);
});
