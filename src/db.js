// src/db.js

import sqlite3 from 'sqlite3';
import util from 'node:util';
import scrambled from 'puppyscrambled';

import fs from 'node:fs';
import path from 'node:path';

export let db;

export let existingUsernames;

export function assignDBMethods(db) {
    Object.assign(db, {
        runQuery:   util.promisify(db.run.bind(db)),
        getOne:     util.promisify(db.get.bind(db)),
        getAll:     util.promisify(db.all.bind(db)),
    });
};

const createTable = async () => {
    await db.runQuery(`CREATE TABLE IF NOT EXISTS usernames (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT NOT NULL UNIQUE,
        taken INTEGER DEFAULT 0,
        length INTEGER DEFAULT 0,
        checked_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`);
};

export const checkUsernameTaken = (username) => {
    return existingUsernames.has(username);
};

export const insertUsername = async (username, taken) => {
    existingUsernames.set(username, taken); // update cache
    const query = `INSERT INTO usernames (username, taken, length) VALUES (?, ?, ?)`;
    await db.runQuery(query, [username, taken, username.length]);
};

export const updateUsername = async (username, taken, name = "unknown") => {
    if (checkUsernameTaken(username)) {
        // console.log(`Updating username ${username} to ${taken}`);
        if (existingUsernames.get(username) == taken) return; // no need to update if the value is the same
        await db.runQuery(`UPDATE usernames SET taken = ? WHERE username = ?`, [taken, username]);
    } else {
        console.log(`Inserting new username ${username} with taken status ${taken}, from ${name}`);
        await insertUsername(username, taken); // insert new username
    };
};

export const getNewRandomUsername = async () => {
    while (true) {
        const username = scrambled.getRandomDiscordUsername();
        const taken = await checkUsernameTaken(username);
        if (!taken) {
            return username;
        };
        //else continue the loop
    };
};

export const getCountValidUsernames = async (length, taken) => {
    const query = `SELECT COUNT(*) as count FROM usernames WHERE length = ? AND taken = ?`;
    const result = await db.getOne(query, [length, taken]);
    return result.count;
};

export const mergeDB = async (result, extraDB = "import") => {
    const stats = { total: 0, taken: 0, notTaken: 0, name: extraDB };

    console.log(`Merging ${extraDB} with ${result.length} rows...`);
    let newUsernames = result.filter(row => !existingUsernames.has(row.username));

    // await db.runQuery(`BEGIN TRANSACTION`);

    // for (const [i, row] of result.entries()) {
    //     stats.total++;
    //     row.taken ? stats.taken++ : stats.notTaken++;

    //     await updateUsername(row.username, row.taken); // update the username in the main db

    //     if (i % 1000 === 0) console.log(`Processed ${i}/${result.length} rows...`);
    // };

    const promises = result.map(async (row, i) => {
        stats.total++;
        row.taken ? stats.taken++ : stats.notTaken++;
    
        await updateUsername(row.username, row.taken); // update the username in the main db
    
        if (i % 1000 === 0) console.log(`Processed ${i}/${result.length} rows...`);
    });
    
    await Promise.all(promises);

    // await db.runQuery(`COMMIT`);

    console.log(`Merged ${stats.total} usernames from ${extraDB} (${stats.taken} taken, ${stats.notTaken} not taken), new usernames: ${newUsernames.length}, total usernames: ${existingUsernames.size}`);
};

export async function initDB(dbPath = './store/thxnk.db') {
    db = new sqlite3.Database(dbPath);

    assignDBMethods(db);

    await createTable();

    const existingRows = await db.getAll(`SELECT username, taken FROM usernames`);
    existingUsernames = new Map(existingRows.map(row => [row.username, row.taken]));

    const extraDBsPath = './store/extraDBs/';
    if (!fs.existsSync(extraDBsPath)) {
        fs.mkdirSync(extraDBsPath, { recursive: true });
    };

    //read all dbs in extraDBsPath and merge their usernames into the main db
    //then delete the extra dbs

    const extraDBs = fs.readdirSync(extraDBsPath).filter(file => file.endsWith('.db'));

    for (const extraDB of extraDBs) {
        const extraDBPath = path.join(extraDBsPath, extraDB);
        const extraDBInstance = new sqlite3.Database(extraDBPath);
        assignDBMethods(extraDBInstance);

        const result = await extraDBInstance.getAll(`SELECT * FROM usernames`);

        await mergeDB(result, extraDB);

        //close the extra db
        extraDBInstance.close();

        fs.unlinkSync(extraDBPath);
    };
};