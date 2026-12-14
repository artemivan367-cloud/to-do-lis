const fs = require("node:fs");
const {createHash} = require("node:crypto");
const sharp = require("sharp");
process.chdir(__dirname);
const read = p => fs.readFileSync(p, "utf8");
const fonts = "node_modules/@fontsource-variable/manrope/";
const icons = "node_modules/@phosphor-icons/core/";
const svg = (id) => {
  const weight = id.match(/-(fill|bold)$/)?.[1] || "regular";
  return read(icons+"assets/"+weight+"/"+id+".svg").trim();
};
async function build() {
  let html = read("src/page.html");
  const fontCSS = read(fonts+"wght.css").split("/*").filter(s=>/^ manrope-(latin|cyrillic)-wght/.test(s))
    .map(s=>"/*"+s.replace(/\.\/files\/(.+?)\)/,(_,filename)=>"data:font/woff2;base64,"+fs.readFileSync(fonts+"files/"+filename).toString("base64")+")")).join("");
  html = html.replace("/*fonts*/",fontCSS).replace("/*style*/",read("src/style.css")).replace("/*app*/",()=>read("src/app.js"));
  const names = ["check-bold","sun","moon","plus-bold","star","star-fill","pencil-simple","trash","calendar-blank","x-bold","list-checks"];
  const sprites = names.map(id=>svg(id).replace(/<svg [^>]+>/,'<symbol id="i-'+id+'" viewBox="0 0 256 256">').replace("</svg>", "</symbol>")).join("\n");
  const logo = svg("check-bold").replace('fill="currentColor">','fill="white"><rect width="256" height="256" fill="#138452" rx="66"/><g transform="translate(19 19) scale(.85)">').replace("</svg>","</g></svg>");
  html = html.replace("<!--icons-->",sprites).replace("{{favicon}}","data:image/svg+xml;base64,"+Buffer.from(logo).toString("base64"));
  for (const name of ["day", "night"]) {
    const bytes = await sharp("assets/"+name+".png").webp({quality:89,effort:5}).toBuffer();
    html = html.replace("{{"+name+"}}","data:image/webp;base64,"+bytes.toString("base64"));
  }
  const licenses = [fonts,icons].map(p=>read(p+"LICENSE")).join("\n").replaceAll("--","—");
  html = html.replace("<!--licenses-->","<!--\n"+licenses+"\n-->").replace(/\r\n?/g,"\n");
  // Pin only the two first-party scripts and the single static stylesheet.
  function hashes(tag,expected) {
    const blocks = [...html.matchAll(new RegExp("<"+tag+">([\\s\\S]*?)</"+tag+">","g"))];
    if (blocks.length !== expected) throw new Error("Review the inline "+tag+" blocks");
    return blocks.map(([,source])=>"'sha256-"+createHash("sha256").update(source).digest("base64")+"'").join(" ");
  }
  const policy = [
    "default-src 'none'", "script-src "+hashes("script",2), "script-src-attr 'none'",
    "style-src "+hashes("style",1), "style-src-attr 'none'", "img-src data:", "font-src data:",
    "connect-src 'none'", "object-src 'none'", "frame-src 'none'", "worker-src 'none'",
    "base-uri 'none'", "form-action 'none'", "require-trusted-types-for 'script'", "trusted-types 'none'"
  ].join("; ");
  html = html.replace("{{policy}}",policy);
  // Package only the self-contained HTML. No scripts, credentials or build tree are copied.
  const headers = {
    "Content-Security-Policy":policy+"; frame-ancestors 'none'",
    "X-Frame-Options":"DENY",
    "X-Content-Type-Options":"nosniff",
    "Referrer-Policy":"no-referrer",
    "Permissions-Policy":"camera=(), microphone=(), geolocation=(), payment=(), usb=(), display-capture=()",
    "Cross-Origin-Opener-Policy":"same-origin",
    "Cross-Origin-Resource-Policy":"same-origin",
    "Cache-Control":"no-cache"
  };
  const config = {
    "$schema":"https://openapi.vercel.sh/vercel.json",
    "outputDirectory":"public",
    "headers":[{source:"/(.*)",headers:Object.entries(headers).map(([key,value])=>({key,value}))}]
  };
  fs.mkdirSync("public",{recursive:true});
  fs.writeFileSync("public/index.html",html);
  fs.writeFileSync("vercel.json",JSON.stringify(config,null,2)+"\n");
}
build().catch(e=>{console.error(e);process.exitCode=1});
