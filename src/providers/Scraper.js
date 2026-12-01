import fs from 'node:fs';
import path from 'path';
import { Worker } from 'worker_threads';
import { SocksProxyAgent } from 'socks-proxy-agent';
import { HttpProxyAgent } from 'http-proxy-agent';
import { HttpsProxyAgent } from 'https-proxy-agent';
import log from 'puppylog';
import id from 'puppyid';
import { getLastSavedTimestamp } from 'puppymisc';
import scrambled from 'puppyscrambled';
import { createBasicAgent, selectHostWithCooldown } from '../utils.js';

export default class Scraper {
    constructor(config, proxyDB) {
        this.config = config;
        this.proxyDB = proxyDB;
        this.hosts = [];
        this.hostUsage = {};
        this.cooldowns = new Map();
        this.cooldownMs = config.scraper?.cooldownMs || 7 * 60 * 1000;
        
        // Paths
        this.storeDir = this.config.storeDir || './store';
        this.outputPath = path.join(this.storeDir, 'scraped_proxies.json');
    }

    loadScrapedProxies() {
        try {
            if (!fs.existsSync(this.outputPath)) return;
            const data = fs.readFileSync(this.outputPath, 'utf8');
            let newHosts = JSON.parse(data);

            if (newHosts.length < 20) {
                this.hosts = [...new Set(this.hosts.concat(newHosts))];
                console.log("Scraper hosts merged!", this.hosts.length);
            } else {
                this.hosts = newHosts;
                console.log("Scraper hosts updated!", this.hosts.length);
            }
            this.hostUsage = {};
        } catch (error) {
            console.error("Error loading scraper hosts:", error);
            this.hosts = [];
        }
    }

    reportFailure(agentOrHost) {
        const host = typeof agentOrHost === 'string' ? agentOrHost : (agentOrHost?._puppyHost || agentOrHost?.USINGSCRAPED);
        if (host) {
            this.cooldowns.set(host, Date.now() + this.cooldownMs);
        }
    }

    getHostAny(url = '') {
        if (!this.hosts || this.hosts.length === 0) {
            log.error(id, "No hosts available from scraper! IP would be exposed!");
            // In a library, we shouldn't process.exit. We throw.
            throw new Error("No hosts available from scraper");
        }

        return selectHostWithCooldown(this.hostUsage, this.hosts, this.cooldowns, url);
    }

    getHost(url = '', type = "socks") {
        let max = 10000;
        let count = 0;
        while (count < max) {
            const host = this.getHostAny(url);
            if (host.startsWith(type)) {
                return host;
            }
            count++;
        }
        log.error(id, `No matching host found that starts with '${type}'`);
        if (type.startsWith("http")) {
            return this.getHost(url, "socks");
        }
        return null;
    }

    getAgent(url = '', type = "socks") {
        const conf = this.config.scraper;
        if (conf && conf.use && this.hosts && this.hosts.length > 0) {
            if (conf.reducedmode && !(url.includes("googleapis") || url.includes("/game/"))) {
                return null;
            }
            const socksProxy = this.getHost(url, type);
            if (!socksProxy) return null;

            const agent = createBasicAgent(socksProxy);
            if (!agent) return null;
            agent.USINGSCRAPED = socksProxy;
            agent._puppyProvider = 'scraper';
            agent._puppyHost = socksProxy;
            return agent;
        }
        return null;
    }

    async runCollector(force = false) {
        let lastSaved = (Date.now() - getLastSavedTimestamp(this.outputPath)) / 1000; // ms to seconds
        if (lastSaved && !force) {
            console.log("lastSaved", lastSaved);
            let timeBetweenScrapes = (this.config?.scraper?.timeBetweenScrapes || 10) * 60; // mins to seconds
            if (lastSaved < timeBetweenScrapes) {
                console.log(`Proxies saved < ${timeBetweenScrapes}s ago, skipping.`);
                return;
            }
        }

        return new Promise((resolve, reject) => {
            try {
                // Pointing to the worker file. 
                // Note: In a real npm package, ensure 'src/workers/collector.js' is included
                const workerUrl = new URL('../workers/collector.js', import.meta.url);
                const worker = new Worker(workerUrl);
                
                worker.postMessage(["deploy", { config: this.config }]);

                worker.on('message', async (message) => {
                    worker.terminate();
                    // The worker returns raw proxies, we process them into DB
                    await this.proxyDB.dealWithProxies(message, this.outputPath);
                    this.loadScrapedProxies(); // Reload memory
                    resolve();
                });

                worker.on('error', (error) => {
                    console.error("Worker error:", error);
                    reject(error);
                });
            } catch (error) {
                console.error("Proxy collector launch error:", error);
                reject(error);
            }
        });
    }
}