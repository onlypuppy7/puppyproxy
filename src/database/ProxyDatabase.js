import sqlite3 from 'sqlite3';
import fs from 'node:fs';
import path from 'path';
import { assignDBMethods } from './DatabaseUtils.js';

export default class ProxyDatabase {
    constructor(config) {
        this.config = config;
        this.storeDir = config.storeDir || './store';
        this.dbPath = path.join(this.storeDir, 'proxies.db');
        this.db = null;
    }

    async init() {
        if (!fs.existsSync(this.storeDir)) fs.mkdirSync(this.storeDir, { recursive: true });
        this.db = new sqlite3.Database(this.dbPath);
        this.db.configure("busyTimeout", 30000);
        assignDBMethods(this.db);
        await this.setupTables();
    }

    async setupTables() {
        await this.db.runQuery(`CREATE TABLE IF NOT EXISTS proxies (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            url TEXT UNIQUE NOT NULL,
            last_worked_at INTEGER DEFAULT 0,
            time_added INTEGER DEFAULT (strftime('%s', 'now'))
        )`);
        
        await this.db.runQuery(`CREATE TABLE IF NOT EXISTS flags (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            key TEXT UNIQUE NOT NULL,
            value TEXT NOT NULL
        )`);

        await this.db.runQuery(`INSERT OR IGNORE INTO flags (key, value) VALUES (?, ?)`, ["current_iteration", 0]);
    }

    async dealWithProxies(newProxies, outputPath) {
        console.log("Dealing with proxies:", newProxies.length);
        
        let currentIteration = Number((await this.db.getOne(`SELECT value FROM flags WHERE key = ?`, "current_iteration")).value);
        
        let existingProxies = await this.db.getAll(`SELECT url FROM proxies`);
        
        for (const proxy of newProxies) {
            let existingProxy = existingProxies.find(p => p.url === proxy);
            if (!existingProxy) {
                await this.db.runQuery(`INSERT OR IGNORE INTO proxies (url, last_worked_at) VALUES (?, ?)`, [proxy, currentIteration]);
            } else {
                await this.db.runQuery(`UPDATE proxies SET last_worked_at = ? WHERE url = ?`, [currentIteration, proxy]);
            }
        }

        await this.db.runQuery(`UPDATE flags SET value = ? WHERE key = ?`, [currentIteration + 1, "current_iteration"]);

        // Select working proxies (worked in last 3 iterations)
        let decentProxies = await this.db.getAll(`SELECT url FROM proxies WHERE last_worked_at >= ?`, [currentIteration - 3]);
        let decentProxiesArray = decentProxies.map(p => p.url);

        // Merge extra proxies
        const extraProxiesPath = path.join(this.storeDir, 'extra_proxies.json');
        if (!fs.existsSync(extraProxiesPath)) {
            fs.writeFileSync(extraProxiesPath, JSON.stringify([]), 'utf8');
        }
        let extraProxies = JSON.parse(fs.readFileSync(extraProxiesPath, 'utf8'));
        decentProxiesArray = [...new Set([...decentProxiesArray, ...extraProxies])];

        console.log(`Writing ${decentProxiesArray.length} proxies to ${outputPath}`);
        
        try {
            fs.writeFileSync(outputPath, JSON.stringify(decentProxiesArray), 'utf8');
        } catch (err) {
            console.error("Error writing proxies to json:", err.message);
        }
    }
}