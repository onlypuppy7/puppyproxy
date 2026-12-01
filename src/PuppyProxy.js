import IPVanish from './providers/IPVanish.js';
import Scraper from './providers/Scraper.js';
import List from './providers/List.js';
import ProxyDatabase from './database/ProxyDatabase.js';
import RequestClient from './network/RequestClient.js';
import log from 'puppylog';
import id from 'puppyid';
import { originals } from './constants.js';
import os from 'os';
import path from 'path';

export default class PuppyProxy {
    /**
     * @param {Object} config - The configuration object
     */
    constructor(config = {}) {
        this.config = config;
        this.defaultDataDir = this.resolveDataDir();
        this.config.storeDir = this.config.storeDir || this.defaultDataDir;
        console.log("Using data store directory:", this.config.storeDir);
        
        // Initialize Modules
        this.proxyDB = new ProxyDatabase(this.config);
        
        this.ipvanish = new IPVanish(this.config, this.defaultDataDir);
        this.scraper = new Scraper(this.config, this.proxyDB);
        this.list = new List(this.config);
        
        // Request Client needs access to this instance to get agents
        this.request = new RequestClient(this, this.config);
    }
    
    resolveDataDir() {
        const appName = 'puppyproxy-data';
        switch (process.platform) {
            case 'win32':
                return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), appName);
            case 'darwin':
                return path.join(os.homedir(), 'Library', 'Application Support', appName);
            default: // Linux and others
                return path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), appName);
        }
    }

    /**
     * Initialize the PuppyProxy system
     * @param {boolean} forceCollector - Whether to force run the proxy collector
     */
    async init(forceCollector = false) {
        await this.proxyDB.init();
        
        // Load scraped proxies into memory
        await this.scraper.runCollector(forceCollector);
        await this.scraper.loadScrapedProxies();

        if (this.config.scraper?.autoCollectProxies) {
            log.info(id, `Auto proxy collection enabled. Running every ${this.config.scraper.autoCollectProxies} minutes.`);
            setInterval(async () => {
                await this.scraper.runCollector();
            }, (this.config.scraper.autoCollectProxies) * 60e3); // minutes to ms
        }
    }

    /**
     * Centralized method to get an agent based on preference
     * @param {string} url 
     * @param {string|string[]} preferredAgent - 'list', 'ipvanish', 'scraper', 'none', or an ordered fallback array
     */
    getAgent(url, preferredAgent = null) {
        const candidates = Array.isArray(preferredAgent)
            ? preferredAgent
            : preferredAgent
                ? [preferredAgent]
                : ['list', 'ipvanish', 'scraper'];

        const providers = {
            list: this.list,
            ipvanish: this.ipvanish,
            scraper: this.scraper
        };

        let lastError = null;

        for (const candidate of candidates) {
            if (candidate === 'none') {
                if (this.config.LOG?.connectNoProxy) {
                    log.muted(id, `Attempting to connect to ${url} with no proxy`);
                }
                return null;
            }

            const provider = providers[candidate] || null;
            if (!provider) continue;

            try {
                const agent = provider.getAgent(url);
                if (agent) {
                    if (this.config.LOG?.connect) {
                        log.magenta(id, `Attempting to connect to ${url} via ${candidate}: ${agent.USINGSCRAPED || 'internal'}`);
                    }
                    return agent;
                }
            } catch (error) {
                lastError = error;
                if (this.config.LOG?.error) {
                    log.warning(id, `Agent '${candidate}' failed for ${url}: ${error.message}`);
                }
            }
        }

        const proxyWanted = Array.isArray(preferredAgent)
            ? preferredAgent.some((p) => p !== 'none')
            : Boolean(preferredAgent && preferredAgent !== 'none');

        if (proxyWanted || this.config.list?.use || this.config.ipvanish?.use || this.config.scraper?.use) {
            const errorMsg = lastError
                ? lastError.message
                : `Error!! Wanted proxy but none returned for connect to ${url} (Pref: ${JSON.stringify(preferredAgent)})`;
            log.error(id, errorMsg);
            throw lastError || new Error(errorMsg);
        }

        if (this.config.LOG?.connectNoProxy) {
            log.muted(id, `Attempting to connect to ${url} with no proxy`);
        }
        return null;
    }

    reportFailure(agent) {
        if (!agent?._puppyProvider) return;
        const providers = {
            list: this.list,
            ipvanish: this.ipvanish,
            scraper: this.scraper
        };
        providers[agent._puppyProvider]?.reportFailure?.(agent);
    }

    createProxyRequest(url, options = {}) {
        return this.request.createProxyRequest(url, options);
    }

    createProxyRequestPool(url, options = {}) {
        return this.request.createProxyRequestPool(url, options);
    }

    /**
     * Trigger the proxy collection worker
     */
    async collectProxies(force = false) {
        return this.scraper.runCollector(force);
    }

    createGlobalPatch(fetchOverride = this.request.fetch.bind(this.request), wsOverride = this.request.wsBasic.bind(this.request), fetchRule = () => true, wsRule = () => true) {
        console.log(!!originals.fetch, !!originals.WebSocket, "Creating global fetch/WebSocket patch for PuppyProxy");

        //override global fetch and WebSocket to use PuppyProxy

        if (fetchOverride) {
            const newFetch = (url, options = {}) => {
                if (!fetchRule(url, options)) {
                    return originals.fetch(url, options);
                } else return fetchOverride(url, options);
            };
            //global fetch
            global.fetch = newFetch;
            //i couldnt work out node-fetch
        };

        wsOverride && (global.WebSocket = class extends originals.WebSocket {
            constructor(...args) {
                if (args.length > 0 && !wsRule(args[0], args[1])) {
                    return new originals.WebSocket(...args);
                } else return wsOverride(...args);
            }
        });
    }
}