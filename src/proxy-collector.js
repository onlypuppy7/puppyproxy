// src/proxy-collector.js

//basic
import fs from 'node:fs';
import path from 'node:path';
//
import fetch from 'node-fetch';
import WebSocket from 'ws';
// import { createAgent } from 'misc';
//
import log from 'puppylog';
import request from './request.js';
import { parentPort } from 'worker_threads';
//
import pLimit from 'p-limit';
//

//this one is rough around the edges

const wsUrl = 'wss://shellshock.io/matchmaker/';
const httpUrl = 'https://st1.lumidiagames.com';
const checkCount = 40e3;
const timeoutMs = 15e3;
// const ips = new Set();
let socksProxies = [];
let config = {};

async function fetchProxies() {
    console.log("Fetching proxy list...");
    let proxyList = [];
    try {
        async function parseTraditionalList(url, kind) {
            let response = await request.fetchBasic(url+"?v="+Date.now(), {preferredAgent: "none"});
            let txt = await response.text();
            let proxies = txt
                .trim()
                .replaceAll(kind,"")
                .split("\n")
                .map(proxy => `${kind}${proxy}`);
    
            proxyList = [
                ...proxyList,
                ...proxies
            ];
            // console.log(`Found ${proxies.length} ${kind} proxies from `+url);
        };

        let checks = [
            "socks5",
            "socks4",
            // "http", //0.00000001% success rate, tends to inflate count too because of the amount of proxies and their quality
            // "https" //https causes damning issues
        ];

        let response //= await request.fetchBasic("https://www.socks-proxy.net/", {preferredAgent: "none"});
        let txt //= await response.text();
        let match //= /UTC\.[\n]+([\d.:]+\n)+<\/textarea>/.exec(txt);
        // if (!match) throw new Error("Failed to parse proxy list.");
        // let proxies = match[0]
        //     .replace(/UTC\.[\n]+|<\/textarea>/g, '')
        //     .trim()
        //     .split("\n")
        //     .map(proxy => `socks5://${proxy}`);

        // if (checks.includes("socks5") || checks.includes("socks4")) {
        //     proxyList = [
        //         ...proxyList,
        //         ...proxies
        //     ];
        //     console.log(`Found ${proxies.length} proxies from socks-proxy.`);
        // };

        if (checks.includes("socks5")) {
            try {
                let socks5ProxyLists = [
                    "https://raw.githubusercontent.com/TheSpeedX/PROXY-List/refs/heads/master/socks5.txt",
                    "https://raw.githubusercontent.com/vakhov/fresh-proxy-list/refs/heads/master/socks5.txt",
                    "https://github.com/hookzof/socks5_list/raw/refs/heads/master/proxy.txt",
                    "https://raw.githubusercontent.com/monosans/proxy-list/main/proxies/socks5.txt",
                    "https://api.openproxylist.xyz/socks5.txt",
                    "https://raw.githubusercontent.com/B4RC0DE-TM/proxy-list/main/SOCKS5.txt",
                    "https://raw.githubusercontent.com/ShiftyTR/Proxy-List/master/socks5.txt",
                    // "https://raw.githubusercontent.com/jetkai/proxy-list/main/online-proxies/txt/proxies-socks5.txt", //not updated
                    "https://raw.githubusercontent.com/roosterkid/openproxylist/main/SOCKS5_RAW.txt",
                    "https://proxyspace.pro/socks5.txt",
                    // "https://www.proxy-list.download/api/v1/get?type=socks5", //takes ages
                    // "https://raw.githubusercontent.com/proxifly/free-proxy-list/refs/heads/main/proxies/protocols/socks5/data.txt", //27% //dead
                    "https://raw.githubusercontent.com/ErcinDedeoglu/proxies/refs/heads/main/proxies/socks5.txt",
                    "https://github.com/vmheaven/VMHeaven-Free-Proxy-Updated/raw/refs/heads/main/socks5.txt",
                    "https://github.com/Vann-Dev/proxy-list/raw/refs/heads/main/proxies/socks5.txt",
                    "https://github.com/ebrasha/abdal-proxy-hub/raw/refs/heads/main/socks5-proxy-list-by-EbraSha.txt",
                    "https://raw.githubusercontent.com/iplocate/free-proxy-list/refs/heads/main/protocols/socks5.txt",
                    "https://github.com/Anonym0usWork1221/Free-Proxies/raw/refs/heads/main/proxy_files/socks5_proxies.txt",
                    "https://github.com/murtaja89/public-proxies/raw/refs/heads/main/proxies_socks5.txt",
                    "https://github.com/Konorze/public-proxies/raw/refs/heads/main/proxies_socks5.txt",
                    // "https://raw.githubusercontent.com/fyvri/fresh-proxy-list/archive/storage/classic/socks5.txt", //like 50k
                ];
                
                const results = await Promise.all(
                    socks5ProxyLists.map(list => parseTraditionalList(list, "socks5://"))
                );
        
                console.log(`Successfully processed ${results.length} socks5 proxy lists`);
            } catch (error) {
                console.error("An error occurred while processing proxy lists:", error);
            };
        };

        if (checks.includes("socks4")) {
            try {
                let socks4ProxyLists = [
                    "https://github.com/TheSpeedX/PROXY-List/raw/refs/heads/master/socks4.txt",
                    "https://github.com/proxifly/free-proxy-list/raw/refs/heads/main/proxies/protocols/socks4/data.txt",
                    "https://github.com/MuRongPIG/Proxy-Master/raw/refs/heads/main/socks4_checked.txt",
                    "https://github.com/vakhov/fresh-proxy-list/raw/refs/heads/master/socks4.txt",
                    "https://github.com/dpangestuw/Free-Proxy/raw/refs/heads/main/socks4_proxies.txt",
                    "https://github.com/ALIILAPRO/Proxy/raw/refs/heads/main/socks4.txt",
                    "https://github.com/vmheaven/VMHeaven-Free-Proxy-Updated/raw/refs/heads/main/socks4.txt",
                    "https://github.com/Vann-Dev/proxy-list/raw/refs/heads/main/proxies/socks4.txt",
                    "https://github.com/ebrasha/abdal-proxy-hub/raw/refs/heads/main/socks4-proxy-list-by-EbraSha.txt",
                    "https://raw.githubusercontent.com/iplocate/free-proxy-list/refs/heads/main/protocols/socks4.txt",
                    "https://github.com/Anonym0usWork1221/Free-Proxies/raw/refs/heads/main/proxy_files/socks4_proxies.txt",
                    // "https://raw.githubusercontent.com/fyvri/fresh-proxy-list/archive/storage/classic/socks4.txt", //too many
                    "https://api.proxyscrape.com/v2/?request=displayproxies&protocol=socks4"
                ];

                const results = await Promise.all(
                    socks4ProxyLists.map(list => parseTraditionalList(list, "socks4://"))
                );
        
                console.log(`Successfully processed ${results.length} socks4 proxy lists`);
            } catch (error) {
                console.error("An error occurred while processing proxy lists:", error);
            };
        };

        if (checks.includes("http")) {
            try {
                let httpProxyLists = [
                    "https://github.com/dpangestuw/Free-Proxy/raw/refs/heads/main/http_proxies.txt",
                    "https://github.com/vakhov/fresh-proxy-list/raw/refs/heads/master/http.txt",
                ];

                const results = await Promise.all(
                    httpProxyLists.map(list => parseTraditionalList(list, "http://"))
                );
        
                console.log(`Successfully processed ${results.length} http proxy lists`);
            } catch (error) {
                console.error("An error occurred while processing proxy lists:", error);
            };
        };

        if (checks.includes("https")) {
            try {
                let httpsProxyLists = [
                    "https://github.com/vakhov/fresh-proxy-list/raw/refs/heads/master/https.txt",
                    "https://github.com/javadbazokar/PROXY-List/raw/refs/heads/main/https.txt",
                ];

                const results = await Promise.all(
                    httpsProxyLists.map(list => parseTraditionalList(list, "https://"))
                );
        
                console.log(`Successfully processed ${results.length} https proxy lists`);
            } catch (error) {
                console.error("An error occurred while processing proxy lists:", error);
            };
        };
    } catch (err) {
        console.error("Error fetching proxies:", err.message);
    };

    proxyList = Math.shuffleArray(proxyList);

    let uniqueProxies = [...new Set(proxyList)];
    const dupeCount = proxyList.length - uniqueProxies.length;
    
    log.highlight(`Proxies ${proxyList.length} collected, removed ${dupeCount} dupes, final total ${uniqueProxies.length}`);

    let limitProxies = config.scraper.limitProxies;

    if (limitProxies < uniqueProxies.length) {
        console.log(`Limiting proxies to ${limitProxies}...`);

        uniqueProxies = uniqueProxies.slice(0, limitProxies);
    };

    proxyList = null;

    return uniqueProxies;
};

async function checkProxy(socksOrHttpProxy) {
    const proxyRegex = /^(socks5|socks4|socks5h|http|https):\/\/(?:[^:@\s]+(?::[^:@\s]*)?@)?\d{1,3}(?:\.\d{1,3}){3}:\d{2,5}$/i;

    if (!proxyRegex.test(socksOrHttpProxy)) {
        // log.warning("Invalid proxy format:", socksOrHttpProxy);
        return false;
    }

    const maxTimeAllowed = config.scraper.timeoutMax; //in seconds, lower for less proxies but higher quality

    let method = "http"; // 'ws' or 'http' , ws requires LS dev to be running
    // console.log(socksOrHttpProxy)

    if (socksOrHttpProxy.startsWith("http")) {
        method = "http";
    };

    if (method === "http") {
        return new Promise(async (resolve) => {
            try {
                let agent = createAgent(socksOrHttpProxy);
                let timeStart = Date.now();
    
                const controller = new AbortController();
                const timeout = setTimeout(() => controller.abort(), timeoutMs);

                const response = await fetch(httpUrl, {
                    method: 'HEAD',
                    agent,
                    signal: controller.signal
                });

                let timeTaken = (Date.now() - timeStart)/1000;
    
                if (response.status === 200) {
                    if (timeTaken > maxTimeAllowed) {
                        // log.orange(`HTTP response returned for proxy: ${socksOrHttpProxy} in [${timeTaken.toFixed(2)}s]`);
                        socksOrHttpProxy = null;
                    } else {
                        // log.success(`HTTP response returned for proxy: ${socksOrHttpProxy} in [${timeTaken.toFixed(2)}s]`);
                    };
                    resolve(socksOrHttpProxy);
                } else {
                    resolve(null);
                };
            } catch (error) {
                // console.error("Error checking proxy:", error);
                resolve(null);
            };
        });
    } else return new Promise(async (resolve) => {
        try {
            const agent = createAgent(socksOrHttpProxy);
            const options = { agent, 
                headers: {
                    'accept-encoding': 'gzip, deflate, br, zstd',
                    'accept-language': 'en-US,en;q=0.9',
                    'cache-control': 'no-cache',
                    'connection': 'Upgrade',
                    'host': 'shellshock.io',
                    'origin': 'https://shellshock.io',
                    'pragma': 'no-cache',
                    'sec-websocket-extensions': 'permessage-deflate; client_max_window_bits',
                    // 'sec-websocket-key': generateWebSocketKey(),
                    // 'sec-websocket-version': '13',
                    // 'upgrade': 'websocket',
                    'user-agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36'
                }
            };
    
            let func = ()=>{};

            let timeout = setTimeout(() => {
                func();
                resolve(null);
            }, timeoutMs);

            // await new Promise(resolve => setTimeout(resolve, scrambled.getRandomInt(0, 15e3)));
    
            const ws = new WebSocket(wsUrl, options);

            func = ()=>ws.close();

            let timeStart = Date.now();
    
            ws.on('open', () => {
                // log.magenta(`Connected using proxy: ${socksProxy}`);
                ws.send('{ "command": "regionList" }');
            });
    
            ws.on('message', (data) => {
                clearTimeout(timeout);
                const msg = JSON.parse(data.toString());
                if (msg.command == "regionList") {
                    let timeTaken = (Date.now() - timeStart)/1000;
                    // ips.add(ip.ip);
                    ws.close();
                    if (timeTaken > maxTimeAllowed) {
                        log.orange(`Result returned for proxy: ${socksOrHttpProxy} in [${timeTaken.toFixed(2)}s]`);
                        socksOrHttpProxy = null;
                    } else {
                        log.success(`Result returned for proxy: ${socksOrHttpProxy} in [${timeTaken.toFixed(2)}s]`);
                    };
                    resolve(socksOrHttpProxy);
                } else {
                    // console.log(msg)
                }
            });
    
            ws.on('error', (err) => {
                clearTimeout(timeout);
                // log.dim(`Error with proxy ${socksProxy}:`, err.message);
                // log.error(err);
                resolve(null);
            });
    
            ws.on('close', () => {
                clearTimeout(timeout);
                resolve(null);
            });
        } catch (error) {
            // log.error("Error checking proxy:", error);
            resolve(null);
        };
    });
};

async function getProxies() {
    let allProxies = await fetchProxies();

    allProxies = Math.shuffleArray(allProxies);

    if (allProxies.length === 0) {
        console.log("No proxies to test.");
        return;
    };

    console.log(`Testing up to ${checkCount} proxies...`);
    let time = Date.now();

    async function testProxiesSpaced(proxies) {
        const limit = pLimit(250);
        let completed = 0;
        let success = 0;
        const total = proxies.length;
        const start = Date.now();

        const interval = setInterval(() => {
            const elapsed = (Date.now() - start) / 1000;
            const rate = completed / elapsed;
            const remaining = total - completed;
            const eta = rate > 0 ? remaining / rate : Infinity;

            // console.log(
            //     `✅ Checked ${completed}/${total} proxies ` +
            //     `(${((completed / total) * 100).toFixed(1)}%) ` +
            //     `| 🟢 Success: ${success} ` +
            //     `| Elapsed: ${elapsed.toFixed(1)}s ` +
            //     `| ETA: ${eta.toFixed(1)}s`
            // );
        }, 5000);

        const results = await Promise.all(
            proxies.map(proxy =>
                limit(() =>
                    checkProxy(proxy.replaceAll("\r", ""))
                        .then(result => {
                            if (result) success++;
                            return result;
                        })
                        .finally(() => completed++)
                )
            )
        );

        clearInterval(interval);
        const duration = ((Date.now() - start) / 1000).toFixed(1);
        console.log(`🏁 Finished checking all ${total} proxies in ${duration}s. 🟢 Success: ${success}`);

        return results;
    }

    const socksProxiesOnly = allProxies.filter(p => p.startsWith("socks")).slice(0, checkCount);
    const httpProxiesOnly  = allProxies.filter(p => p.startsWith("http")).slice(0, checkCount);

    console.log("ATTENTION! This can take AGES!! Like up to 15 minutes or more depending on the amount of proxies and their quality.");
    console.log("doing socks.", socksProxiesOnly.length);
    const socksResults = await testProxiesSpaced(socksProxiesOnly);
    console.log("finished socks. doing http.", httpProxiesOnly.length);
    const httpResults = await testProxiesSpaced(httpProxiesOnly);
    console.log("finished http. continuing...");

    const workingSocks = socksResults.filter(Boolean);
    const workingHttp  = httpResults.filter(Boolean);

    console.log(`✅ SOCKS proxies working: ${workingSocks.length} / ${socksProxiesOnly.length}`);
    console.log(`✅ HTTP(S) proxies working: ${workingHttp.length} / ${httpProxiesOnly.length}`);

    let workingProxies = [...workingSocks, ...workingHttp];
    console.log(`\nTesting complete. Found ${workingProxies.length} working proxies. Total: ${allProxies.length}. ${((workingProxies.length/allProxies.length)*100).toFixed(2)}%`);
    console.log(`\nTime taken: ${(Date.now() - time)/1000}s`);
    // console.log("Working proxies:", workingProxies);
    // console.log("Unique IPs:", Array.from(ips));

    workingProxies = Math.shuffleArray(workingProxies);

    allProxies = null;
    // ips.clear();

    return workingProxies;
};

export default getProxies;

parentPort && parentPort.on('message', async (msg) => {
    const [cmd, message, wsId] = msg;
    // console.log("received", cmd, 'from main thread:', message);

    switch (cmd) {
        case "deploy":
            (async () => {
                Object.assign(config, message.config);
                parentPort.postMessage(await getProxies());
            })();
    };
});