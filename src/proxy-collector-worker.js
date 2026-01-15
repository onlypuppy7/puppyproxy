// src/proxy-collector-worker.js

//
import { Worker } from 'worker_threads';
import { genHostsScraper } from './proxies/scraper.js';
//
import sqlite3 from 'sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { getLastSavedTimestamp } from 'puppymisc';
import { assignDBMethods } from './db.js';
//

export const scraped_proxiesPath = path.join('store', 'scraped_proxies.json');
// console.log("################\n", scraped_proxiesPath, "\n\n\n\n\n#################")
let dbPath = './store/proxies.db';

export let proxyDB = new sqlite3.Database(dbPath);

assignDBMethods(proxyDB);

async function dealWithProxies(newProxies) {
    console.log("dealing with proxies", newProxies.length);

    await proxyDB.runQuery(`CREATE TABLE IF NOT EXISTS proxies (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        url TEXT UNIQUE NOT NULL,
        last_worked_at INTEGER DEFAULT 0,
        time_added INTEGER DEFAULT (strftime('%s', 'now'))
    )`);

    await proxyDB.runQuery(`CREATE TABLE IF NOT EXISTS flags (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        key TEXT UNIQUE NOT NULL,
        value TEXT NOT NULL
    )`);

    await proxyDB.runQuery(`INSERT OR IGNORE INTO flags (key, value) VALUES (?, ?)`, ["current_iteration", 0]);

    let currentIteration = Number((await proxyDB.getOne(`SELECT value FROM flags WHERE key = ?`, "current_iteration")).value);

    console.log("currentIteration", currentIteration);

    let existingProxies = await proxyDB.getAll(`SELECT url FROM proxies`);

    for (const proxy of newProxies) {
        let existingProxy = existingProxies.find(p => p.url === proxy);

        if (!existingProxy) {
            await proxyDB.runQuery(`INSERT OR IGNORE INTO proxies (url, last_worked_at) VALUES (?, ?)`, [proxy, currentIteration]);
        } else {
            await proxyDB.runQuery(`UPDATE proxies SET last_worked_at = ? WHERE url = ?`, [currentIteration, proxy]);
        };
    };

    await proxyDB.runQuery(`UPDATE flags SET value = ? WHERE key = ?`, [currentIteration + 1, "current_iteration"]);

    //get all proxies that are at currentIteration or like currentIteration - 3
    let decentProxies = await proxyDB.getAll(`SELECT url FROM proxies WHERE last_worked_at >= ?`, [currentIteration - 3]);
    let decentProxiesCount = decentProxies.length;

    console.log("decentProxies", decentProxiesCount);
    console.log("dealt with proxies", newProxies.length);

    let decentProxiesArray = decentProxies.map(p => p.url);

    const extraProxiesPath = path.join('store', 'extra_proxies.json');
    if (!fs.existsSync(extraProxiesPath)) {
        fs.writeFileSync(extraProxiesPath, JSON.stringify([]), 'utf8');
    };
    let extraProxies = JSON.parse(fs.readFileSync(extraProxiesPath, 'utf8'));

    console.log("extraProxies", extraProxies.length);

    decentProxiesArray = decentProxiesArray.concat(extraProxies);
    decentProxiesArray = [...new Set(decentProxiesArray)];

    console.log("decentProxiesArray", decentProxiesArray.length);

    let proxyConfig = JSON.stringify(decentProxiesArray);

    fs.mkdirSync(path.dirname(scraped_proxiesPath), { recursive: true });

    try {
        fs.writeFileSync(scraped_proxiesPath, proxyConfig, 'utf8');
        console.log(`Proxies written to ${scraped_proxiesPath}`);
    } catch (err) {
        console.error("Error writing proxies to json:", err.message);
    };
};

export function getProxies(force, config = {}) {
    let lastSaved = (Date.now() - getLastSavedTimestamp(scraped_proxiesPath)) / 1e3;

    if (lastSaved && !force) {
        console.log("lastSaved", lastSaved);
        let timeBetweenThing = 25 * 60;
        if (lastSaved < timeBetweenThing) {
            console.log("Proxies were saved less than "+timeBetweenThing+" seconds ago, skipping proxy collection.");
            return;
        };
    };

    return new Promise(async (resolve, reject) => {
        try {
            const worker = new Worker(new URL('./proxy-collector.js', import.meta.url));
            worker.postMessage(["deploy", { config }]);
            worker.on('message', async (message) => {
                // console.log(message);
                worker.terminate();

                await dealWithProxies(message);

                genHostsScraper();
                resolve();
            });
            worker.on('error', (error) => {
                console.error("error in worker", error);
                reject(error);
            });
        } catch (error) {
            console.error("error in proxy collector", error);
            reject(error);
        };
    });
};