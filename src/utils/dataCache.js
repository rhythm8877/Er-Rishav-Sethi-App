/**
 * Simple in-memory cache for API responses
 * Prevents unnecessary re-fetches when navigating between screens
 */
class DataCache {
  constructor() {
    this.cache = new Map();
    this.timestamps = new Map();
    this.defaultTTL = 5 * 60 * 1000; // 5 minutes default TTL
  }

  set(key, data, ttl = this.defaultTTL) {
    this.cache.set(key, data);
    this.timestamps.set(key, Date.now() + ttl);
  }

  get(key) {
    const timestamp = this.timestamps.get(key);
    if (!timestamp || Date.now() > timestamp) {
      // Cache expired or doesn't exist
      this.cache.delete(key);
      this.timestamps.delete(key);
      return null;
    }
    return this.cache.get(key);
  }

  has(key) {
    return this.get(key) !== null;
  }

  clear(key) {
    this.cache.delete(key);
    this.timestamps.delete(key);
  }

  clearAll() {
    this.cache.clear();
    this.timestamps.clear();
  }
}

// Singleton instance
export const dataCache = new DataCache();

