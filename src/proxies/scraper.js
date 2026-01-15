// src/proxies/scraper.js
import fs from 'node:fs';
import path from 'path';
import { createAgent } from '../utils.js';
import log from 'puppylog';
import id from 'puppyid';
import config from '#config';

const configPath = path.join('store', 'scraped_proxies.json');

let hosts = [];

let hostUsage = {};

export function genHostsScraper() {
    try {
        const data = fs.readFileSync(configPath, 'utf8');
        let newHosts = JSON.parse(data);

        if (newHosts.length < 20) {
            //merge newHosts with hosts
            hosts = hosts.concat(newHosts);
            //remove duplicates from hosts
            hosts = [...new Set(hosts)];
            console.log("Scraper hosts merged!", hosts.length);
        } else {
            //replace hosts with newHosts
            hosts = newHosts;
            console.log("Scraper hosts updated!", hosts.length);
        };

        hostUsage = {};
    } catch (error) {
        hosts = [];
    };
};

genHostsScraper();

// console.log(hosts);

function getHostAny(url='') {
    if (!hosts || hosts.length === 0) {
        log.error(id, "No hosts available from scraper! IP would be exposed!");
        process.exit(12);
    };

    if (!hostUsage[url]) {
        hostUsage[url] = Math.shuffleArray(JSON.parse(JSON.stringify(hosts)));
    };

    const takenHost = hostUsage[url].shift();
    hostUsage[url].push(takenHost);

    return takenHost;
};

export function getHost(url='', TYPE="socks") {
    let max = 10e3; // fallback max iterations
    let count = 0;

    while (count < max) {
        const host = getHostAny(url);
        if (host.startsWith(TYPE)) {
            return host;
        };
        count++;
    };

    log.error(id, `No matching host found that starts with '${TYPE}'`);
    if (TYPE.startsWith("http")) {
        return getHost(url, "socks");
    };
};

export function getAgent(url='', TYPE="socks") {
    if (config.scraper.use && hosts && hosts.length > 0) {
        if (config.scraper.reducedmode && !(
            url.includes("googleapis") || 
            url.includes("/game/")
        )) return null;

        const socksProxy = getHost(url, TYPE);

        const agent = createAgent(socksProxy);

        agent.USINGSCRAPED = socksProxy;

        return agent;
    } else return null;
};

export default {
    getHost,
    getAgent
};