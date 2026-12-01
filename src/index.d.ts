// index.d.ts
/// <reference types="node" />

import { Agent } from 'http';
import { WebSocket as WS } from 'ws';

/**
 * Configuration for PuppyProxy
 */
export interface PuppyProxyConfig {
    storeDir?: string;
    failuresBeforeFallback?: number;
    ipvanish?: {
        use?: boolean;
        creds?: {
            username: string;
            password: string;
        };
        reducedmode?: boolean;
        cooldownMs?: number;
    };
    list?: {
        use?: boolean;
        input?: string | string[];
        proxies?: string | string[];
        file?: string;
        defaultProtocol?: 'http' | 'https' | 'socks4' | 'socks5';
        reducedmode?: boolean;
        cooldownMs?: number;
    };
    scraper?: {
        use?: boolean;
        timeBetweenScrapes?: number;
        maxProxiesToCheck?: number;
        limitProxies?: number;
        timeoutPerProxy?: number;
        timeoutMax?: number;
        verbose?: boolean;
        logStatus?: boolean;
        proxyTypes?: Array<'socks4' | 'socks5' | 'http' | 'https'>;
        timeoutFetch?: number;
        timeoutWs?: number;
        maxRetries?: number;
        cooldownMs?: number;
    };
    LOG?: {
        connect?: boolean;
        connectNoProxy?: boolean;
        response?: boolean;
        error?: boolean;
        minor?: boolean;
    };
}

/**
 * Main PuppyProxy class
 */
export default class PuppyProxy {
    constructor(config: PuppyProxyConfig);
    
    config: PuppyProxyConfig;
    proxyDB: ProxyDatabase;
    ipvanish: IPVanish;
    scraper: Scraper;
    list: List;
    request: RequestClient;

    /**
     * Initializes the database and runs the proxy collector.
     * @param forceCollector Whether to force scraping proxies
     */
    init(forceCollector?: boolean): Promise<void>;

    /**
     * Get an HTTP/SOCKS agent for the given URL.
     * @param url Target URL
     * @param preferredAgent 'list' | 'ipvanish' | 'scraper' | 'none' or an ordered fallback array
     */
    getAgent(url: string, preferredAgent?: PreferredAgent | PreferredAgent[]): Agent | null;

    /**
     * Report a failed proxy agent to trigger host cooldown.
     */
    reportFailure(agent: Agent | null): void;

    /**
     * Create a ProxyRequest instance
     */
    createProxyRequest(url: string, options?: ProxyRequestOptions): ProxyRequest;

    /**
     * Manually run the proxy collector
     */
    collectProxies(force?: boolean): Promise<void>;

    /**
     * Patches global fetch and WebSocket
     */
    createGlobalPatch(
        fetchOverride?: (url: string, options?: any) => Promise<any>,
        wsOverride?: (url: string, options?: any) => WS,
        fetchRule?: (url: string, options?: any) => boolean,
        wsRule?: (url: string, options?: any) => boolean
    ): void;
}

export type PreferredAgent = 'list' | 'ipvanish' | 'scraper' | 'none';

/**
 * Options for ProxyRequest
 */
export interface ProxyRequestOptions {
    AGENT?: Agent;
    preferredAgent?: PreferredAgent | PreferredAgent[];
    autoNewAgent?: boolean;
    maxRetries?: number;
}

/**
 * Request client
 */
export class RequestClient {
    constructor(proxyManager: PuppyProxy, config: PuppyProxyConfig);
    
    proxyManager: PuppyProxy;
    config: PuppyProxyConfig;
    timeoutWs: number;
    timeoutFetch: number;
    maxRetries: number;

    fetchBasic(url: string, options?: any): Promise<any>;
    fetch(url: string, options?: any): Promise<any>;
    wsBasic(url: string, options?: any): WS;
    ws(
        url: string,
        options?: any,
        onopen?: (ws: WS, event?: any) => void,
        onmessage?: (ws: WS, event?: any) => void,
        onclose?: (ws: WS, event?: any) => void,
        onerror?: (ws: WS, error?: any) => void
    ): Promise<WS>;

    createProxyRequest(url: string, options?: ProxyRequestOptions): ProxyRequest;
}

/**
 * ProxyRequest for single URL
 */
export class ProxyRequest {
    constructor(requestClient: RequestClient, url: string, options?: ProxyRequestOptions);

    client: RequestClient;
    url: string;
    options: ProxyRequestOptions;
    successes: number;

    success(): void;
    failure(): void;
    newAgent(url?: string): Agent | null;

    fetchBasic(url?: string, dataAppend?: any): Promise<any>;
    fetch(url?: string, dataAppend?: any): Promise<any>;
    wsBasic(url?: string, dataAppend?: any): WS;
    ws(
        url?: string,
        dataAppend?: any,
        onopen?: (ws: WS, event?: any) => void,
        onmessage?: (ws: WS, event?: any) => void,
        onclose?: (ws: WS, event?: any) => void,
        onerror?: (ws: WS, error?: any) => void
    ): Promise<WS>;
}

/**
 * Proxy database wrapper
 */
export class ProxyDatabase {
    constructor(config: PuppyProxyConfig);

    config: PuppyProxyConfig;
    dbPath: string;
    db: any;

    init(): Promise<void>;
    dealWithProxies(newProxies: string[], outputPath: string): Promise<void>;
}

/**
 * Scraper for external proxies
 */
export class Scraper {
    constructor(config: PuppyProxyConfig, proxyDB: ProxyDatabase);

    runCollector(force?: boolean): Promise<void>;
    loadScrapedProxies(): Promise<void>;
    getAgent(url?: string, type?: 'socks' | 'http'): Agent | null;
}

/**
 * IPVanish proxy provider
 */
export class IPVanish {
    constructor(config: PuppyProxyConfig);

    getAgent(url: string): Agent | null;
}

/**
 * List proxy provider
 */
export class List {
    constructor(config: PuppyProxyConfig);

    hosts: string[];
    loadProxies(overrideInput?: string | string[]): void;
    getAgent(url?: string): Agent | null;
}