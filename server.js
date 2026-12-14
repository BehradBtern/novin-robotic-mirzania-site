/* Zero-dependency static server for local preview.
   Usage: node server.js   (then open http://localhost:8080/)
   Change the port with the PORT environment variable. */
const http = require("http");
const fs = require("fs");
const path = require("path");

const ROOT = __dirname;
const PORT = process.env.PORT ? Number(process.env.PORT) : 8080;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".xml": "application/xml; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
  ".md": "text/markdown; charset=utf-8"
};

const server = http.createServer((req, res) => {
  try {
    const url = new URL(req.url, "http://localhost");
    let p = decodeURIComponent(url.pathname);
    if (p === "/") p = "/index.html";
    const file = path.normalize(path.join(ROOT, p));
    if (file !== ROOT && !file.startsWith(ROOT + path.sep)) {
      res.writeHead(403); res.end("Forbidden"); return;
    }
    fs.readFile(file, (err, data) => {
      if (err) {
        /* mirror production: a missing page is the branded 404, a missing asset
           stays a plain 404 so tests can tell the two apart */
        const wantsHtml = (req.headers.accept || "").includes("text/html");
        if (wantsHtml && !path.extname(file)) {
          fs.readFile(path.join(ROOT, "404.html"), (e2, page) => {
            res.writeHead(404, { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" });
            res.end(e2 ? "Not found" : page);
          });
          return;
        }
        res.writeHead(404, { "Content-Type": "text/plain" });
        res.end("Not found: " + p);
        return;
      }
      res.writeHead(200, {
        "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
        "Cache-Control": "no-store"
      });
      res.end(data);
    });
  } catch (e) {
    res.writeHead(500); res.end("Server error");
  }
});

server.listen(PORT, () => {
  console.log("Serving " + ROOT + " on http://localhost:" + PORT + "/");
});
