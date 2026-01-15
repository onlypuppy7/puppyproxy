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

export default class Scraper {
    constructor(config, proxyDB) {
        this.config = config;
        this.proxyDB = proxyDB; // Reference to ProxyDatabase instance
        this.hosts = [];
        this.hostUsage = {};
        
        // Paths
        this.storeDir = this.config.storeDir || './store';
        this.outputPath = path.join(this.storeDir, 'scraped_proxies.json');
    }

    createAgent(proxyUrl) {
        if (proxyUrl.startsWith('socks')) return new SocksProxyAgent(proxyUrl);
        if (proxyUrl.startsWith('http:')) return new HttpProxyAgent(proxyUrl);
        if (proxyUrl.startsWith('https:')) return new HttpsProxyAgent(proxyUrl);
        return null;
    }

    genHostsScraper() {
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

    // Alias for init
    async loadScrapedProxies() {
        this.genHostsScraper();
    }

    getHostAny(url = '') {
        if (!this.hosts || this.hosts.length === 0) {
            log.error(id, "No hosts available from scraper! IP would be exposed!");
            // In a library, we shouldn't process.exit. We throw.
            throw new Error("No hosts available from scraper");
        }

        if (!this.hostUsage[url]) {
            this.hostUsage[url] = scrambled.shuffleArray(JSON.parse(JSON.stringify(this.hosts)));
        }

        const takenHost = this.hostUsage[url].shift();
        this.hostUsage[url].push(takenHost);
        return takenHost;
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

            const agent = this.createAgent(socksProxy);
            agent.USINGSCRAPED = socksProxy;
            return agent;
        }
        return null;
    }

    // Worker Orchestration
    async runCollector(force = false) {
        let lastSaved = (Date.now() - getLastSavedTimestamp(this.outputPath)) / 1000;
        if (lastSaved && !force) {
            console.log("lastSaved", lastSaved);
            let timeBetweenScrapes = this.config.scraper.timeBetweenScrapes * 60; // 25 mins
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
                    this.genHostsScraper(); // Reload memory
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