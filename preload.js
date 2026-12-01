/**
 * Shift Report - Preload Script
 * Exposes safe APIs to renderer process
 * Version 5.0 - Phase 2
 */

const { contextBridge, ipcRenderer } = require('electron');

// ============================================================================
// EXPOSE APIs TO RENDERER
// ============================================================================

contextBridge.exposeInMainWorld('electronAPI', {
    // =========================================================================
    // DATABASE OPERATIONS
    // =========================================================================

    db: {
        // Save a report
        saveReport: (reportData) => ipcRenderer.invoke('db:saveReport', reportData),

        // Get all reports
        getAllReports: () => ipcRenderer.invoke('db:getAllReports'),

        // Get reports within date range (for analysis)
        getReportsInRange: (days) => ipcRenderer.invoke('db:getReportsInRange', days),

        // Get database stats
        getStats: () => ipcRenderer.invoke('db:getStats'),

        // Import reports from JSON array
        importReports: (reports) => ipcRenderer.invoke('db:importReports', reports),

        // Export all reports
        exportReports: () => ipcRenderer.invoke('db:exportReports')
    },

    // =========================================================================
    // USER OPERATIONS
    // =========================================================================

    users: {
        // Get all users
        getAll: () => ipcRenderer.invoke('users:getAll'),

        // Verify PIN
        verifyPin: (name, pin) => ipcRenderer.invoke('users:verifyPin', name, pin),

        // Update PIN
        updatePin: (name, newPin) => ipcRenderer.invoke('users:updatePin', name, newPin),

        // Get user role and permissions
        getRole: (name) => ipcRenderer.invoke('users:getRole', name)
    },

    // =========================================================================
    // FILE SYSTEM OPERATIONS
    // =========================================================================

    fs: {
        // Get configured paths
        getPaths: () => ipcRenderer.invoke('fs:getPaths'),

        // Check folder access
        checkAccess: () => ipcRenderer.invoke('fs:checkAccess'),

        // Get history files from shared folder
        getHistoryFiles: () => ipcRenderer.invoke('fs:getHistoryFiles'),

        // Save history to shared folder
        saveHistory: (exportedBy) => ipcRenderer.invoke('fs:saveHistory', exportedBy),

        // Save export file (Excel, PDF)
        saveExport: (filename, buffer) => ipcRenderer.invoke('fs:saveExport', filename, buffer),

        // Open folder in file explorer
        openFolder: (folderKey) => ipcRenderer.invoke('fs:openFolder', folderKey),

        // Get folder stats
        getStats: () => ipcRenderer.invoke('fs:getStats'),

        // Show save dialog
        showSaveDialog: (options) => ipcRenderer.invoke('fs:showSaveDialog', options),

        // Show open dialog
        showOpenDialog: (options) => ipcRenderer.invoke('fs:showOpenDialog', options),

        // Read file content
        readFile: (filePath) => ipcRenderer.invoke('fs:readFile', filePath)
    },

    // =========================================================================
    // SYNC OPERATIONS
    // =========================================================================

    sync: {
        // Trigger manual sync from folder
        trigger: () => ipcRenderer.invoke('sync:trigger'),

        // Get sync status
        getStatus: () => ipcRenderer.invoke('sync:getStatus'),

        // Force full re-sync
        forceSync: () => ipcRenderer.invoke('sync:forceSync'),

        // Export to shared folder
        exportToFolder: (exportedBy) => ipcRenderer.invoke('sync:exportToFolder', exportedBy)
    },

    // =========================================================================
    // CONFIG & SETTINGS
    // =========================================================================

    config: {
        // Get app config
        get: () => ipcRenderer.invoke('config:get')
    },

    settings: {
        // Get a setting
        get: (key, defaultValue) => ipcRenderer.invoke('settings:get', key, defaultValue),

        // Set a setting
        set: (key, value) => ipcRenderer.invoke('settings:set', key, value)
    },

    // =========================================================================
    // AUDIT LOG
    // =========================================================================

    audit: {
        // Log an action
        log: (userName, action, details) => ipcRenderer.invoke('audit:log', userName, action, details),

        // Get audit log
        getLog: (limit) => ipcRenderer.invoke('audit:getLog', limit)
    },

    // =========================================================================
    // EVENT LISTENERS
    // =========================================================================

    on: (channel, callback) => {
        const validChannels = [
            'sync:started',
            'sync:completed',
            'sync:error',
            'file:changed',
            'notification:show'
        ];

        if (validChannels.includes(channel)) {
            ipcRenderer.on(channel, (event, ...args) => callback(...args));
        }
    },

    removeListener: (channel, callback) => {
        ipcRenderer.removeListener(channel, callback);
    }
});

// ============================================================================
// PLATFORM INFO
// ============================================================================

contextBridge.exposeInMainWorld('platform', {
    isWindows: process.platform === 'win32',
    isMac: process.platform === 'darwin',
    isLinux: process.platform === 'linux',
    appVersion: '5.0.0'
});

console.log('[PRELOAD] APIs exposed to renderer');
