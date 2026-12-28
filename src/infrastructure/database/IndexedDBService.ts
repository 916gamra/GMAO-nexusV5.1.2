/**
 * Unified Industrial IndexedDB Service - GMAO Architecture
 * Single Source of Truth for client-side high-capacity persistence.
 *
 * Capabilities:
 * 1. Key-Value Store ('app_data'): High performance getItem/setItem/setItemsBatch for state & snapshots.
 * 2. Relational Entity Stores: Structured collections with indexes (machines, articles, warehouse_items, etc.).
 * 3. Safe Fallback: Graceful degradation to In-Memory Map in SSR/Node/Vitest environments without hangs or retries.
 * 4. Exponential Backoff & Retry: Resilient execution for browser environment quirks.
 */

import { Logger } from '../../core/logger/LoggerService';

const DB_NAME = 'CIOB_GMAO_INDUSTRIAL_DB';
const DB_VERSION = 3;

interface IndexedDBServiceOptions {
  openTimeoutMs?: number;
  retryBaseDelayMs?: number;
  retries?: number;
}

class IndexedDBService {
  dbName: string;
  version: number;
  db: any;
  retries: number;
  openTimeoutMs: number;
  retryBaseDelayMs: number;
  initPromise: Promise<any> | null;
  fallbackMemoryStore: Map<string, any>;
  lastError: string | null;
  lastErrorAt: number | null;

  constructor(
    dbName = DB_NAME,
    version = DB_VERSION,
    options: IndexedDBServiceOptions = {}
  ) {
    this.dbName = dbName;
    this.version = version;
    this.db = null;
    this.retries = options.retries ?? 3;
    this.openTimeoutMs = options.openTimeoutMs ?? 3000;
    this.retryBaseDelayMs = options.retryBaseDelayMs ?? 100;
    this.initPromise = null;
    // Fast in-memory fallback store when IndexedDB is unavailable (e.g. Node/Vitest test environment)
    this.fallbackMemoryStore = new Map();
    this.lastError = null;
    this.lastErrorAt = null;
  }

  private recordError(error: unknown, fallbackMessage: string): void {
    const message =
      error instanceof Error && error.message
        ? error.message
        : typeof error === 'string' && error.trim()
        ? error
        : fallbackMessage;
    this.lastError = message;
    this.lastErrorAt = Date.now();
  }

  getHealthStatus(): {
    supported: boolean;
    connected: boolean;
    lastError: string | null;
    lastErrorAt: number | null;
  } {
    return {
      supported: this.isSupported(),
      connected: Boolean(this.db),
      lastError: this.lastError,
      lastErrorAt: this.lastErrorAt,
    };
  }

  isSupported() {
    try {
      return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined' && window.indexedDB !== null;
    } catch {
      return false;
    }
  }

  delay(ms: number) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  /**
   * Initializes and opens the IndexedDB database.
   * In non-browser/test environments, immediately resolves to null without retries.
   * On failure, resets `initPromise` so subsequent operations can recover automatically.
   */
  async init() {
    if (this.db) return this.db;
    if (this.initPromise !== null) return this.initPromise;

    if (!this.isSupported()) {
      return null;
    }

    const pendingInit = (async () => {
      for (let attempt = 1; attempt <= this.retries; attempt++) {
        try {
          const openedDb = await this._openDB();
          if (!openedDb) {
            throw new Error('IndexedDB open returned null');
          }
          this.db = openedDb;
          this.lastError = null;
          this.lastErrorAt = null;

          if (typeof openedDb.addEventListener === 'function' || 'onversionchange' in openedDb) {
            openedDb.onversionchange = () => {
              try {
                openedDb.close();
              } catch {
                // ignore close errors during version upgrade
              }
              if (this.db === openedDb) {
                this.db = null;
                this.initPromise = null;
              }
            };
            openedDb.onclose = () => {
              if (this.db === openedDb) {
                this.db = null;
                this.initPromise = null;
              }
            };
          }

          await this.requestPersistentStorage();
          Logger.info(`✅ IndexedDB [${this.dbName} v${this.version}] initialized successfully`);
          return this.db;
        } catch (error: any) {
          this.recordError(error, 'IndexedDB open failed');
          Logger.warn(`⚠️ IndexedDB open retry ${attempt}/${this.retries}: ${error?.message || error}`);
          if (attempt === this.retries) {
            Logger.error('❌ Failed to open IndexedDB after retries:', error);
            return null;
          }
          await this.delay(this.retryBaseDelayMs * Math.pow(2, attempt - 1));
        }
      }
      return null;
    })();

    this.initPromise = pendingInit;
    const result = await pendingInit;
    if (!result && this.initPromise === pendingInit) {
      // Never leave a permanently failed initPromise stuck in memory
      this.initPromise = null;
    }
    return result;
  }

  /**
   * Requests browser persistent storage protection so OS/browser never auto-evicts GMAO IndexedDB data.
   */
  async requestPersistentStorage(): Promise<boolean> {
    try {
      if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
        const isPersisted = await navigator.storage.persisted();
        if (!isPersisted) {
          return await navigator.storage.persist();
        }
        return isPersisted;
      }
    } catch {
      // Ignore in unsupported environments
    }
    return false;
  }

  /**
   * Returns normalized storage info for SettingsOverviewTab.
   */
  async getStorageInfo(allocatedCeilingMB = 1024): Promise<{
    activeTier: string;
    usageMB: number;
    quotaMB: number;
    usagePercent: number;
    isPersisted: boolean;
  }> {
    const quotaInfo = await this.getStorageQuotaInfo(allocatedCeilingMB);
    return {
      activeTier: this.isSupported() ? 'IndexedDB' : 'LocalStorage (Fallback)',
      usageMB: Number(quotaInfo.usageMB) || 0,
      quotaMB: Number(quotaInfo.allocatedCeilingMB) || allocatedCeilingMB,
      usagePercent: Number(quotaInfo.percentage) || 0,
      isPersisted: Boolean(quotaInfo.isPersisted),
    };
  }

  /**
   * Returns high-capacity storage quota & usage metrics (Allocated 1GB industrial ceiling by default).
   */
  async getStorageQuotaInfo(allocatedCeilingMB = 1024) {
    const allocatedBytes = allocatedCeilingMB * 1024 * 1024;
    try {
      if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.estimate) {
        const estimate = await navigator.storage.estimate();
        const isPersisted = navigator.storage.persisted ? await navigator.storage.persisted() : false;
        const usageBytes = estimate.usage || 0;
        const browserQuotaBytes = estimate.quota || allocatedBytes;
        return {
          usageBytes,
          usageMB: (usageBytes / (1024 * 1024)).toFixed(2),
          usageKB: (usageBytes / 1024).toFixed(1),
          allocatedCeilingMB,
          allocatedBytes,
          browserQuotaGB: (browserQuotaBytes / (1024 * 1024 * 1024)).toFixed(1),
          percentage: Math.min(100, (usageBytes / allocatedBytes) * 100).toFixed(2),
          isPersisted,
        };
      }
    } catch {
      // Fallback below
    }
    return {
      usageBytes: 0,
      usageMB: '0.00',
      usageKB: '0.0',
      allocatedCeilingMB,
      allocatedBytes,
      browserQuotaGB: '1.0',
      percentage: '0.00',
      isPersisted: false,
    };
  }

  _openDB(): Promise<any> {
    return new Promise<any>((resolve, reject) => {
      try {
        if (!this.isSupported()) {
          return resolve(null);
        }

        let settled = false;
        let timer = setTimeout(() => {
          if (!settled) {
            settled = true;
            reject(new Error('IndexedDB open timed out'));
          }
        }, this.openTimeoutMs);

        const request = window.indexedDB.open(this.dbName, this.version);

        request.onerror = () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            reject(request.error || new Error('Erreur d\'ouverture IndexedDB'));
          }
        };

        request.onblocked = () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            reject(new Error('IndexedDB open blocked'));
          }
        };

        request.onsuccess = () => {
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            resolve(request.result);
          } else {
            try {
              request.result.close();
            } catch {
              // ignore
            }
          }
        };

        request.onupgradeneeded = (event: any) => {
          // Schema migration can take longer on low-end devices; extend open deadline cleanly
          clearTimeout(timer);
          timer = setTimeout(() => {
            if (!settled) {
              settled = true;
              reject(new Error('IndexedDB upgrade timed out'));
            }
          }, Math.max(this.openTimeoutMs * 3, 10000));
          const db = event.target.result;
          const tx = event.target.transaction;
          this._createStores(db, tx);
        };
      } catch (err) {
        reject(err);
      }
    });
  }

  _createStores(db: any, tx: any = null) {
    // 1. Primary Key-Value Store for app state, settings, backups, snapshots
    if (!db.objectStoreNames.contains('app_data')) {
      db.createObjectStore('app_data');
    }

    // 2. Structured Domain Stores
    const entityStores = [
      {
        name: 'machines',
        keyPath: 'id_machine_registered',
        indexes: [
          { name: 'id', keyPath: 'id', unique: false },
          { name: 'id_zone', keyPath: 'id_zone', unique: false },
          { name: 'famille', keyPath: 'famille', unique: false },
          { name: 'statut', keyPath: 'statut', unique: false },
        ],
      },
      {
        name: 'articles',
        keyPath: 'ref',
        indexes: [
          { name: 'type', keyPath: 'type', unique: false },
          { name: 'zone', keyPath: 'zone', unique: false },
          { name: 'alerte', keyPath: 'alerte', unique: false },
        ],
      },
      {
        name: 'warehouse_items',
        keyPath: 'id_warehouse_item',
        indexes: [
          { name: 'id_machine_registered', keyPath: 'id_machine_registered', unique: false },
          { name: 'category', keyPath: 'category', unique: false },
          { name: 'part_type', keyPath: 'part_type', unique: false },
          { name: 'status', keyPath: 'status', unique: false },
        ],
      },
      {
        name: 'movements',
        keyPath: 'id',
        indexes: [
          { name: 'ref', keyPath: 'ref', unique: false },
          { name: 'date', keyPath: 'date', unique: false },
          { name: 'type', keyPath: 'type', unique: false },
        ],
      },
      {
        name: 'interventions',
        keyPath: 'id',
        indexes: [
          { name: 'code_machine', keyPath: 'code_machine', unique: false },
          { name: 'statut', keyPath: 'statut', unique: false },
          { name: 'type_panne', keyPath: 'type_panne', unique: false },
          { name: 'zone', keyPath: 'zone', unique: false },
        ],
      },
      {
        name: 'preventive',
        keyPath: 'id',
        indexes: [
          { name: 'code_machine', keyPath: 'code_machine', unique: false },
          { name: 'statut', keyPath: 'statut', unique: false },
          { name: 'frequence', keyPath: 'frequence', unique: false },
        ],
      },
      {
        name: 'users',
        keyPath: 'id',
        indexes: [
          { name: 'username', keyPath: 'username', unique: false },
          { name: 'role', keyPath: 'role', unique: false },
        ],
      },
      {
        name: 'bom_ledger',
        keyPath: 'id',
        indexes: [
          { name: 'id_machine_registered', keyPath: 'id_machine_registered', unique: false },
          { name: 'ref_element', keyPath: 'ref_element', unique: false },
          { name: 'element_type', keyPath: 'element_type', unique: false },
        ],
      },
    ];

    for (const s of entityStores) {
      let objectStore;
      if (!db.objectStoreNames.contains(s.name)) {
        objectStore = db.createObjectStore(s.name, { keyPath: s.keyPath });
      } else {
        objectStore = tx ? tx.objectStore(s.name) : null;
      }

      if (objectStore && s.indexes) {
        for (const idx of s.indexes) {
          if (!objectStore.indexNames.contains(idx.name)) {
            objectStore.createIndex(idx.name, idx.keyPath, { unique: idx.unique || false });
          }
        }
      }
    }
  }

  // ==========================================
  // SECTION 1: Key-Value API (Store: 'app_data')
  // ==========================================

  /**
   * Retrieves an item from 'app_data' store with fallback.
   */
  async getItem<T = any>(key: string, fallback: T = null as T): Promise<T> {
    if (!this.isSupported()) {
      return this.fallbackMemoryStore.has(key) ? this.fallbackMemoryStore.get(key) : fallback;
    }

    try {
      const db = await this.init();
      if (!db) {
        return this.fallbackMemoryStore.has(key) ? this.fallbackMemoryStore.get(key) : fallback;
      }

      return new Promise((resolve) => {
        try {
          const tx = db.transaction('app_data', 'readonly');
          const store = tx.objectStore('app_data');
          const req = store.get(key);
          req.onsuccess = () => resolve(req.result !== undefined ? req.result : fallback);
          req.onerror = () => resolve(fallback);
        } catch {
          resolve(fallback);
        }
      });
    } catch {
      return fallback;
    }
  }

  private _awaitTransaction(tx: any, fallbackError: string): Promise<boolean> {
    return new Promise((resolve) => {
      let settled = false;
      const done = (ok: boolean, err?: unknown) => {
        if (settled) return;
        settled = true;
        if (!ok) {
          this.recordError(err, fallbackError);
        }
        resolve(ok);
      };
      tx.oncomplete = () => done(true);
      tx.onerror = () => done(false, tx.error);
      tx.onabort = () => done(false, tx.error || new Error(`${fallbackError} (transaction aborted)`));
    });
  }

  /**
   * Sets a single item in 'app_data' store.
   * Returns `false` honestly if IndexedDB is supported by the browser but failed to open or commit.
   */
  async setItem(key: string, value: unknown): Promise<boolean> {
    this.fallbackMemoryStore.set(key, value);

    if (!this.isSupported()) {
      return true;
    }

    try {
      const db = await this.init();
      if (!db) {
        this.recordError(this.lastError, `IndexedDB unavailable while writing '${key}'`);
        return false;
      }

      const tx = db.transaction('app_data', 'readwrite');
      const store = tx.objectStore('app_data');
      const resultPromise = this._awaitTransaction(tx, `IndexedDB setItem failed for '${key}'`);
      store.put(value, key);
      return await resultPromise;
    } catch (err) {
      this.recordError(err, `IndexedDB setItem threw for '${key}'`);
      return false;
    }
  }

  /**
   * Batch write multiple key-value pairs to 'app_data' in a single atomic transaction.
   * Returns `false` honestly if IndexedDB is supported by the browser but failed to open or commit.
   */
  async setItemsBatch(itemsMap: Record<string, unknown> = {}): Promise<boolean> {
    if (!itemsMap || typeof itemsMap !== 'object') return false;

    // Update fallback memory
    for (const [key, value] of Object.entries(itemsMap)) {
      this.fallbackMemoryStore.set(key, value);
    }

    if (!this.isSupported()) {
      return true;
    }

    try {
      const db = await this.init();
      if (!db) {
        this.recordError(this.lastError, 'IndexedDB unavailable during setItemsBatch');
        return false;
      }

      const tx = db.transaction('app_data', 'readwrite');
      const store = tx.objectStore('app_data');
      const resultPromise = this._awaitTransaction(tx, 'IndexedDB setItemsBatch transaction failed');
      for (const [key, value] of Object.entries(itemsMap)) {
        store.put(value, key);
      }
      return await resultPromise;
    } catch (err) {
      this.recordError(err, 'IndexedDB setItemsBatch threw');
      return false;
    }
  }

  /**
   * Removes an item from 'app_data' store.
   * Returns `false` honestly if IndexedDB is supported by the browser but failed to open or commit.
   */
  async removeItem(key: string): Promise<boolean> {
    this.fallbackMemoryStore.delete(key);

    if (!this.isSupported()) {
      return true;
    }

    try {
      const db = await this.init();
      if (!db) {
        this.recordError(this.lastError, `IndexedDB unavailable while removing '${key}'`);
        return false;
      }

      const tx = db.transaction('app_data', 'readwrite');
      const store = tx.objectStore('app_data');
      const resultPromise = this._awaitTransaction(tx, `IndexedDB removeItem failed for '${key}'`);
      store.delete(key);
      return await resultPromise;
    } catch (err) {
      this.recordError(err, `IndexedDB removeItem threw for '${key}'`);
      return false;
    }
  }

  /**
   * Alias for removeItem
   */
  async deleteItem(key: string): Promise<boolean> {
    return this.removeItem(key);
  }

  // ==========================================
  // SECTION 2: Entity Stores API
  // ==========================================

  async getStore(storeName: string, mode: IDBTransactionMode = 'readonly'): Promise<IDBObjectStore | null> {
    const db = await this.init();
    if (!db || !db.objectStoreNames.contains(storeName)) return null;
    const tx = db.transaction([storeName], mode);
    return tx.objectStore(storeName);
  }

  /**
   * Retrieves all key-value pairs from an out-of-line key store (defaults to 'app_data')
   * in a single readonly transaction for fast pre-boot IndexedDB-Primary hydration.
   */
  async getAllEntries(storeName = 'app_data'): Promise<Record<string, unknown>> {
    if (!this.isSupported()) {
      const obj: Record<string, unknown> = {};
      if (storeName === 'app_data') {
        for (const [k, v] of this.fallbackMemoryStore.entries()) {
          obj[k] = v;
        }
      }
      return obj;
    }

    try {
      const db = await this.init();
      if (!db || !db.objectStoreNames.contains(storeName)) {
        const obj: Record<string, unknown> = {};
        if (storeName === 'app_data') {
          for (const [k, v] of this.fallbackMemoryStore.entries()) {
            obj[k] = v;
          }
        }
        return obj;
      }

      return new Promise((resolve) => {
        try {
          const tx = db.transaction(storeName, 'readonly');
          const store = tx.objectStore(storeName);

          if (typeof store.getAllKeys === 'function' && typeof store.getAll === 'function') {
            let keys: IDBValidKey[] | null = null;
            let values: unknown[] | null = null;
            let settled = false;

            const finish = () => {
              if (settled || keys === null || values === null) return;
              settled = true;
              const result: Record<string, unknown> = {};
              const len = Math.min(keys.length, values.length);
              for (let i = 0; i < len; i++) {
                result[String(keys[i])] = values[i];
              }
              resolve(result);
            };

            const keysReq = store.getAllKeys();
            const valsReq = store.getAll();
            keysReq.onsuccess = () => {
              keys = keysReq.result || [];
              finish();
            };
            valsReq.onsuccess = () => {
              values = valsReq.result || [];
              finish();
            };
            keysReq.onerror = () => {
              if (!settled) {
                settled = true;
                resolve({});
              }
            };
            valsReq.onerror = () => {
              if (!settled) {
                settled = true;
                resolve({});
              }
            };
          } else {
            const result: Record<string, unknown> = {};
            const cursorReq = store.openCursor();
            cursorReq.onsuccess = (evt: any) => {
              const cursor = evt?.target?.result;
              if (cursor) {
                result[String(cursor.key)] = cursor.value;
                cursor.continue();
              } else {
                resolve(result);
              }
            };
            cursorReq.onerror = () => resolve(result);
          }
        } catch {
          resolve({});
        }
      });
    } catch (err) {
      Logger.warn(`IndexedDB getAllEntries [${storeName}] error:`, err);
      return {};
    }
  }

  /**
   * Retrieves all items from a given store.
   * For 'app_data', returns a key-value record consistently across browser IDB and fallback mode.
   */
  async getAll(storeName = 'app_data') {
    if (storeName === 'app_data') {
      return this.getAllEntries('app_data');
    }

    if (!this.isSupported()) {
      return [];
    }

    try {
      const store = await this.getStore(storeName, 'readonly');
      if (!store) return [];

      return new Promise((resolve) => {
        const request = store.getAll();
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => resolve([]);
      });
    } catch (err) {
      Logger.warn(`IndexedDB getAll [${storeName}] error:`, err);
      return [];
    }
  }

  /**
   * Polymorphic get:
   * - If 1 argument: get(key) from 'app_data'
   * - If 2 arguments: get(storeName, key)
   */
  async get(storeNameOrKey: string, key: IDBValidKey | null = null): Promise<any> {
    if (key === null) {
      return this.getItem(storeNameOrKey);
    }

    const storeName = storeNameOrKey;
    if (!this.isSupported()) return null;

    try {
      const store = await this.getStore(storeName, 'readonly');
      if (!store) return null;

      return new Promise((resolve) => {
        const request = store.get(key);
        request.onsuccess = () => resolve(request.result || null);
        request.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  /**
   * Puts a record into an entity store and confirms transaction commit.
   */
  async put(storeName: string, data: unknown): Promise<boolean> {
    if (!this.isSupported()) return true;

    try {
      const db = await this.init();
      if (!db || !db.objectStoreNames.contains(storeName)) {
        this.recordError(this.lastError, `IndexedDB store '${storeName}' unavailable for put`);
        return false;
      }

      const tx = db.transaction([storeName], 'readwrite');
      const store = tx.objectStore(storeName);
      const resultPromise = this._awaitTransaction(tx, `IndexedDB put failed in '${storeName}'`);
      store.put(data);
      return await resultPromise;
    } catch (err) {
      this.recordError(err, `IndexedDB put threw in '${storeName}'`);
      return false;
    }
  }

  /**
   * Bulk puts multiple items into an entity store in a single transaction.
   */
  async bulkPut(storeName: string, items: ReadonlyArray<unknown> = []): Promise<boolean> {
    if (!items || items.length === 0) return true;
    if (!this.isSupported()) return true;

    try {
      const db = await this.init();
      if (!db || !db.objectStoreNames.contains(storeName)) {
        this.recordError(this.lastError, `IndexedDB store '${storeName}' unavailable for bulkPut`);
        return false;
      }

      const tx = db.transaction([storeName], 'readwrite');
      const store = tx.objectStore(storeName);
      const resultPromise = this._awaitTransaction(tx, `IndexedDB bulkPut failed in '${storeName}'`);
      for (const item of items) {
        store.put(item);
      }
      return await resultPromise;
    } catch (err) {
      this.recordError(err, `IndexedDB bulkPut threw in '${storeName}'`);
      return false;
    }
  }

  /**
   * Deletes a record from an entity store by key and confirms transaction commit.
   */
  async delete(storeName: string, key: IDBValidKey): Promise<boolean> {
    if (!this.isSupported()) return true;

    try {
      const db = await this.init();
      if (!db || !db.objectStoreNames.contains(storeName)) {
        this.recordError(this.lastError, `IndexedDB store '${storeName}' unavailable for delete`);
        return false;
      }

      const tx = db.transaction([storeName], 'readwrite');
      const store = tx.objectStore(storeName);
      const resultPromise = this._awaitTransaction(tx, `IndexedDB delete failed in '${storeName}'`);
      store.delete(key);
      return await resultPromise;
    } catch (err) {
      this.recordError(err, `IndexedDB delete threw in '${storeName}'`);
      return false;
    }
  }

  /**
   * Clears a store completely (defaults to 'app_data') and confirms transaction commit.
   */
  async clear(storeName = 'app_data'): Promise<boolean> {
    if (storeName === 'app_data') {
      this.fallbackMemoryStore.clear();
    }

    if (!this.isSupported()) return true;

    try {
      const db = await this.init();
      if (!db || !db.objectStoreNames.contains(storeName)) {
        this.recordError(this.lastError, `IndexedDB store '${storeName}' unavailable for clear`);
        return false;
      }

      const tx = db.transaction([storeName], 'readwrite');
      const store = tx.objectStore(storeName);
      const resultPromise = this._awaitTransaction(tx, `IndexedDB clear failed in '${storeName}'`);
      store.clear();
      return await resultPromise;
    } catch (err) {
      this.recordError(err, `IndexedDB clear threw in '${storeName}'`);
      return false;
    }
  }

  async clearAll() {
    return this.clear('app_data');
  }

  /**
   * Factory Reset deep wipe: clears in-memory fallback, clears every object store in the database,
   * closes the active connection, and deletes the IndexedDB database completely.
   */
  async wipeAllStoresAndDeleteDb(): Promise<boolean> {
    this.fallbackMemoryStore.clear();

    if (!this.isSupported()) {
      this.db = null;
      this.initPromise = null;
      return true;
    }

    try {
      const db = await this.init();
      if (db) {
        const storeNames = Array.from(db.objectStoreNames || []) as string[];
        if (storeNames.length > 0) {
          await new Promise<void>((resolve) => {
            try {
              const tx = db.transaction(storeNames, 'readwrite');
              for (const name of storeNames) {
                try {
                  tx.objectStore(name).clear();
                } catch {
                  // ignore per-store clear failure
                }
              }
              tx.oncomplete = () => resolve();
              tx.onerror = () => resolve();
              tx.onabort = () => resolve();
            } catch {
              resolve();
            }
          });
        }
        try {
          db.close();
        } catch {
          // ignore close error
        }
      }
    } catch {
      // continue to deleteDatabase even if open/clear failed
    } finally {
      this.db = null;
      this.initPromise = null;
    }

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(ok);
        }
      };
      const timer = setTimeout(() => done(true), 800);
      try {
        const req = window.indexedDB.deleteDatabase(this.dbName);
        req.onsuccess = () => done(true);
        req.onerror = () => done(false);
        req.onblocked = () => done(true);
      } catch {
        done(false);
      }
    });
  }

  /**
   * Executes an indexed query on an entity store.
   */
  async query(storeName: string, indexName: string, value: any) {
    if (!this.isSupported()) return [];

    try {
      const store = await this.getStore(storeName, 'readonly');
      if (!store || !store.indexNames.contains(indexName)) return [];
      const index = store.index(indexName);

      return new Promise((resolve) => {
        const request = index.getAll(value);
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => resolve([]);
      });
    } catch {
      return [];
    }
  }
}

export const indexedDBService = new IndexedDBService();
export default indexedDBService;
export { IndexedDBService };
