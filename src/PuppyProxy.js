import IPVanish from './providers/IPVanish.js';
import Scraper from './providers/Scraper.js';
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
        this.config.storeDir = this.config.storeDir || this.resolveDataDir();
        console.log("Using data store directory:", this.config.storeDir);
        
        // Initialize Modules
        this.proxyDB = new ProxyDatabase(this.config);
        
        this.ipvanish = new IPVanish(this.config);
        this.scraper = new Scraper(this.config, this.proxyDB);
        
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
     * @param {string} preferredAgent - 'ipvanish', 'scraper', or 'none'
     */
    getAgent(url, preferredAgent = null) {
        const agents = {
            ipvanish: this.ipvanish.getAgent(url),
            scraper: this.scraper.getAgent(url),
            none: null
        };

        // Determine which agent to use based on config and preference
        let use = null;
        
        if (preferredAgent && agents[preferredAgent]) {
            use = preferredAgent;
        } else if (preferredAgent !== "none") {
            if (this.config.ipvanish?.use) use = "ipvanish";
            else if (this.config.scraper?.use) use = "scraper";
        }

        const agent = use ? agents[use] : null;

        // Logging
        if (agent) {
            if (this.config.LOG?.connect) {
                log.magenta(id, `Attempting to connect to ${url} via ${use}: ${agent.USINGSCRAPED || 'internal'}`);
            }
        } else if (preferredAgent !== "none" && (this.config.ipvanish?.use || this.config.scraper?.use)) {
            const errorMsg = `Error!! Wanted proxy but none returned for connect to ${url} (Pref: ${preferredAgent})`;
            log.error(id, errorMsg);
            throw new Error(errorMsg);
        } else {
            if (this.config.LOG?.connectNoProxy) {
                log.muted(id, `Attempting to connect to ${url} with no proxy`);
            }
        }

        return agent;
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