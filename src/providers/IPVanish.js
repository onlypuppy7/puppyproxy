import fs from 'node:fs';
import path from 'node:path';
import { SocksProxyAgent } from 'socks-proxy-agent';
import { IPVANISH_HOSTS } from '../constants.js'; // Moved big list to constants
import scrambled from 'puppyscrambled'; // For Math.shuffleArray

export default class IPVanish {
    constructor(config, defaultDataDir = null) {
        this.config = config;
        this.defaultDataDir = defaultDataDir;
        this.hosts = [...IPVANISH_HOSTS];
        this.hostUsage = {};
        this.globalCreds = this.loadGlobalCreds();
    }

    loadGlobalCreds() {
        const conf = this.config.ipvanish;
        if (conf?.creds?.username && conf?.creds?.password) {
            return conf.creds;
        }

        const searchDirs = [this.defaultDataDir, this.config.storeDir].filter(Boolean);
        for (const dir of new Set(searchDirs)) {
            const credsPath = path.join(dir, 'ipvanish.json');
            try {
                if (fs.existsSync(credsPath)) {
                    const data = JSON.parse(fs.readFileSync(credsPath, 'utf8'));
                    const creds = data?.creds?.username ? data.creds : data;
                    if (creds?.username && creds?.password) {
                        return creds;
                    }
                }
            } catch (error) {
                console.error(`Error reading IPVanish credentials from ${credsPath}:`, error.message);
            }
        }
        return null;
    }

    getHost(url) {
        if (!this.hostUsage[url]) {
            this.hostUsage[url] = scrambled.shuffleArray(JSON.parse(JSON.stringify(this.hosts)));
        }
        const takenHost = this.hostUsage[url].shift();
        this.hostUsage[url].push(takenHost);
        return takenHost;
    }

    getAgent(url) {
        const conf = this.config.ipvanish;
        if (!conf || !conf.use) return null;

        if (conf.reducedmode && !(url.includes("googleapis") || url.includes("/game/"))) {
            return null;
        }

        const credsObj = (conf.creds?.username && conf.creds?.password) ? conf.creds : this.globalCreds;
        if (!credsObj?.username || !credsObj?.password) {
            const expectedPath = path.join(this.defaultDataDir || this.config.storeDir || '.', 'ipvanish.json');
            throw new Error(`IPVanish credentials not provided in config.ipvanish.creds or ${expectedPath}`);
        }

        const creds = `${credsObj.username}:${credsObj.password}`;
        const socksProxy = `socks5://${creds}@${this.getHost(url)}:1080`;
        
        const agent = new SocksProxyAgent(socksProxy);
        agent.USINGSCRAPED = socksProxy;
        return agent;
    }
}