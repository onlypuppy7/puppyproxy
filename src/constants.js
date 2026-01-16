import fetch from "node-fetch";
import { WebSocket } from "ws";

export const IPVANISH_HOSTS = [
    "syd.socks.ipvanish.com",
    "tor.socks.ipvanish.com",
    "par.socks.ipvanish.com",
    "fra.socks.ipvanish.com",
    "lin.socks.ipvanish.com",
    "nrt.socks.ipvanish.com",
    "ams.socks.ipvanish.com",
    "waw.socks.ipvanish.com",
    "lis.socks.ipvanish.com",
    "sin.socks.ipvanish.com",
    "mad.socks.ipvanish.com",
    "sto.socks.ipvanish.com",
    "lon.socks.ipvanish.com",
    "iad.socks.ipvanish.com",
    "atl.socks.ipvanish.com",
    "chi.socks.ipvanish.com",
    "dal.socks.ipvanish.com",
    "den.socks.ipvanish.com",
    "lax.socks.ipvanish.com",
    "mia.socks.ipvanish.com",
    "nyc.socks.ipvanish.com",
    "phx.socks.ipvanish.com",
    "sea.socks.ipvanish.com"
];

export const PROXY_SOURCES = {
    socks5: [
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
    ],
    socks4: [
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
    ],
    http: [
        "https://github.com/dpangestuw/Free-Proxy/raw/refs/heads/main/http_proxies.txt",
        "https://github.com/vakhov/fresh-proxy-list/raw/refs/heads/master/http.txt",
    ],
    https: [
        "https://github.com/vakhov/fresh-proxy-list/raw/refs/heads/master/https.txt",
        "https://github.com/javadbazokar/PROXY-List/raw/refs/heads/main/https.txt",
    ]
};

export const originals = {
    fetch,
    WebSocket,
};