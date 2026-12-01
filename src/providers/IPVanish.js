import fs from 'node:fs';
import path from 'node:path';
import { SocksProxyAgent } from 'socks-proxy-agent';
import { IPVANISH_HOSTS } from '../constants.js'; // Moved big list to constants
import { selectHostWithCooldown } from '../utils.js';

export default class IPVanish {
    constructor(config, defaultDataDir = null) {
        this.config = config;
        this.defaultDataDir = defaultDataDir;
        this.hosts = [...IPVANISH_HOSTS];
        this.hostUsage = {};
        this.cooldowns = new Map();
        this.cooldownMs = config.ipvanish?.cooldownMs || 7 * 60 * 1000;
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

    reportFailure(agentOrHost) {
        const host = typeof agentOrHost === 'string' ? agentOrHost : agentOrHost?._puppyHost;
        if (host) {
            this.cooldowns.set(host, Date.now() + this.cooldownMs);
        }
    }

    getHost(url = '') {
        return selectHostWithCooldown(this.hostUsage, this.hosts, this.cooldowns, url);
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
        const host = this.getHost(url);
        const socksProxy = `socks5://${creds}@${host}:1080`;
        
        const agent = new SocksProxyAgent(socksProxy);
        agent.USINGSCRAPED = socksProxy;
        agent._puppyProvider = 'ipvanish';
        agent._puppyHost = host;
        return agent;
    }
}