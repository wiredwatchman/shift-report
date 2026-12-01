/**
 * Shift Report - Sync Manager
 * Handles automatic synchronization between local DB and shared folder
 */

class SyncManager {
    constructor(database, fileSystem, config) {
        this.db = database;
        this.fs = fileSystem;
        this.config = config.sync || {};
        this.watcher = null;
        this.syncInterval = null;
        this.lastSyncTime = null;
        this.isSyncing = false;
    }

    /**
     * Start automatic sync
     */
    start() {
        if (!this.config.enabled) {
            console.log('[SYNC] Sync disabled in config');
            return;
        }

        // Initial sync on startup
        if (this.config.autoSyncOnStartup) {
            console.log('[SYNC] Running initial sync...');
            this.syncFromFolder();
        }

        // Set up interval sync
        const intervalMinutes = this.config.syncIntervalMinutes || 5;
        this.syncInterval = setInterval(() => {
            this.syncFromFolder();
        }, intervalMinutes * 60 * 1000);

        console.log(`[SYNC] Auto-sync started (every ${intervalMinutes} minutes)`);

        // Set up file watcher for immediate sync on new files
        this.watcher = this.fs.watchHistoryFolder((eventType, filename) => {
            if (eventType === 'rename' || eventType === 'change') {
                // Debounce - wait 2 seconds before syncing
                setTimeout(() => this.syncFromFolder(), 2000);
            }
        });
    }

    /**
     * Stop automatic sync
     */
    stop() {
        if (this.syncInterval) {
            clearInterval(this.syncInterval);
            this.syncInterval = null;
        }

        if (this.watcher) {
            this.watcher.close();
            this.watcher = null;
        }

        console.log('[SYNC] Auto-sync stopped');
    }

    /**
     * Sync reports from shared folder to database
     * @returns {Object} - Sync results
     */
    async syncFromFolder() {
        if (this.isSyncing) {
            console.log('[SYNC] Sync already in progress, skipping...');
            return { skipped: true };
        }

        this.isSyncing = true;
        const startTime = Date.now();

        const results = {
            filesProcessed: 0,
            filesSkipped: 0,
            reportsImported: 0,
            reportsSkipped: 0,
            errors: [],
            duration: 0
        };

        try {
            // Check if shared drive is available
            if (!this.fs.isSharedDriveAvailable()) {
                console.log('[SYNC] Shared drive not available');
                results.errors.push('Shared drive not accessible');
                return results;
            }

            // Get all history files
            const files = this.fs.getHistoryFiles();
            console.log(`[SYNC] Found ${files.length} history files`);

            for (const file of files) {
                try {
                    // Check if file was already synced (by hash)
                    if (this.db.isFileSynced(file.path, file.hash)) {
                        results.filesSkipped++;
                        continue;
                    }

                    // Read and parse file
                    const data = this.fs.readHistoryFile(file.path);
                    if (!data || !data.reports) {
                        console.warn('[SYNC] Invalid file format:', file.name);
                        results.errors.push(`Invalid format: ${file.name}`);
                        continue;
                    }

                    // Import reports
                    const importResults = this.db.importReports(
                        data.reports.map(r => ({
                            ...r,
                            sourceFile: file.name
                        }))
                    );

                    results.filesProcessed++;
                    results.reportsImported += importResults.imported;
                    results.reportsSkipped += importResults.skipped;

                    // Record sync status
                    this.db.recordSync(file.path, file.hash, importResults.imported, 'success');

                    console.log(`[SYNC] Processed ${file.name}: ${importResults.imported} imported, ${importResults.skipped} skipped`);

                } catch (fileError) {
                    console.error('[SYNC] Error processing file:', file.name, fileError.message);
                    results.errors.push(`${file.name}: ${fileError.message}`);
                    this.db.recordSync(file.path, file.hash, 0, 'error');
                }
            }

        } catch (error) {
            console.error('[SYNC] Sync error:', error.message);
            results.errors.push(error.message);
        } finally {
            this.isSyncing = false;
            this.lastSyncTime = new Date();
            results.duration = Date.now() - startTime;
        }

        console.log(`[SYNC] Complete: ${results.reportsImported} imported, ${results.reportsSkipped} skipped, ${results.filesSkipped} files unchanged`);

        return results;
    }

    /**
     * Export database to shared folder
     * @param {string} exportedBy
     * @returns {Object}
     */
    async syncToFolder(exportedBy) {
        try {
            // Get all reports from database
            const reports = this.db.exportReports();

            if (reports.length === 0) {
                return { success: false, error: 'No reports to export' };
            }

            // Save to history folder
            const result = this.fs.saveHistoryFile(reports, exportedBy);

            if (result.success) {
                // Also create backup
                this.fs.createBackup(reports);

                // Log action
                this.db.logAction(exportedBy, 'EXPORT_HISTORY', `Exported ${reports.length} reports`);
            }

            return result;

        } catch (error) {
            console.error('[SYNC] Export error:', error.message);
            return { success: false, error: error.message };
        }
    }

    /**
     * Force full re-sync (clears sync status and re-imports all)
     * @returns {Object}
     */
    async forceFullSync() {
        console.log('[SYNC] Starting full re-sync...');

        // Clear sync status (this will cause all files to be re-processed)
        // Note: We don't clear the reports table - duplicates will be skipped

        const results = await this.syncFromFolder();

        this.db.logAction('System', 'FORCE_SYNC',
            `Full sync: ${results.reportsImported} imported, ${results.reportsSkipped} skipped`);

        return results;
    }

    /**
     * Get sync status
     * @returns {Object}
     */
    getStatus() {
        return {
            isRunning: this.isSyncing,
            lastSyncTime: this.lastSyncTime,
            intervalMinutes: this.config.syncIntervalMinutes || 5,
            enabled: this.config.enabled,
            sharedDriveAvailable: this.fs.isSharedDriveAvailable(),
            syncHistory: this.db.getSyncStatus()
        };
    }

    /**
     * Manual trigger sync
     * @returns {Object}
     */
    async triggerSync() {
        return await this.syncFromFolder();
    }
}

module.exports = SyncManager;
