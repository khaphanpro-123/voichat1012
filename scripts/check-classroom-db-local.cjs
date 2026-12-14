#!/usr/bin/env node
"use strict";

const http = require("node:http");
const { randomBytes, timingSafeEqual } = require("node:crypto");
const { checkConnection, DATABASE } = require("./check-classroom-db.cjs");
const HOST = "classroomtest.3otlrtx.mongodb.net";
const USERNAME = "PHANVANKHA";

async function startLocalDiagnostic({ MongoClient, check = checkConnection, lifetimeMs = 300000 } = {}) {
  const csrf = randomBytes(32).toString("hex");
  let origin = "";
  let used = false;
  let timer;
  const headers = {
    "Cache-Control": "no-store, max-age=0", "Pragma": "no-cache",
    // Native non-CORS form POSTs may carry Origin:null under no-referrer.
    // same-origin preserves the loopback Origin required by the CSRF guard
    // while still suppressing referrers to any other origin.
    "Referrer-Policy": "same-origin", "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
    "Connection": "close",
  };
  const reply = (res, status, payload) => {
    res.writeHead(status, { ...headers, "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify(payload));
  };
  const stop = () => {
    clearTimeout(timer);
    server.close();
    server.closeIdleConnections?.();
  };
  const server = http.createServer(async (req, res) => {
    // Validate Host even for GET, protecting against cross-origin DNS rebinding.
    if (req.headers.host !== origin.slice("http://".length)) {
      reply(res, 403, { success: false, message: "Request rejected" });
      return;
    }
    if (req.method === "GET" && req.url === "/" && !used) {
      res.writeHead(200, { ...headers, "Content-Type": "text/html; charset=utf-8" });
      res.end(`<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Kiểm tra kết nối lớp học</title><style>body{font:18px system-ui;max-width:640px;margin:48px auto;padding:16px}input,button{font:inherit;padding:12px;margin-top:12px;width:100%;box-sizing:border-box}small{display:block;margin-top:16px}</style>
<h1>Kiểm tra database lớp học</h1><p>Nhập mật khẩu database trực tiếp ở đây. Không gửi mật khẩu vào chat.</p>
<p>Database: <strong>${DATABASE}</strong><br>Tài khoản: <strong>${USERNAME}</strong><br>Máy chủ: ${HOST}</p>
<form method="post" action="/check" autocomplete="off"><input type="hidden" name="csrf" value="${csrf}">
<label>Mật khẩu database<input name="password" type="password" autocomplete="off" required maxlength="1024" autofocus></label>
<button type="submit">Kiểm tra một lần</button></form>
<small>Chỉ đọc trạng thái kết nối và metadata. Không đọc bài làm hoặc ghi dữ liệu. Trang tự đóng dịch vụ sau một lần kiểm tra hoặc sau ${Math.ceil(lifetimeMs / 60000)} phút. Mật khẩu chỉ được dùng trong bộ nhớ của tiến trình cục bộ.</small></html>`);
      return;
    }
    if (req.method !== "POST" || req.url !== "/check") {
      reply(res, 404, { success: false, message: "Not found" });
      return;
    }
    if (used) { reply(res, 410, { success: false, message: "Check already used" }); return; }
    if (req.headers.origin !== origin ||
        (req.headers["sec-fetch-site"] && req.headers["sec-fetch-site"] !== "same-origin") ||
        req.headers["content-type"]?.split(";")[0] !== "application/x-www-form-urlencoded") {
      reply(res, 403, { success: false, message: "Request rejected" });
      return;
    }
    let body = "";
    let password = "";
    try {
      let bytes = 0;
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > 4096) { reply(res, 413, { success: false, message: "Request too large" }); return; }
        body += chunk.toString("utf8");
      }
      const fields = new URLSearchParams(body);
      const supplied = fields.getAll("csrf");
      if (supplied.length !== 1 || supplied[0].length !== csrf.length ||
          !timingSafeEqual(Buffer.from(supplied[0]), Buffer.from(csrf))) {
        reply(res, 403, { success: false, message: "Request rejected" });
        return;
      }
      if (fields.getAll("password").length !== 1 || !fields.get("password") || fields.get("password").length > 1024) {
        reply(res, 400, { success: false, message: "Password required" });
        return;
      }
      // Recheck after awaiting the request body: two concurrent POSTs must not
      // both start database connections.
      if (used) { reply(res, 410, { success: false, message: "Check already used" }); return; }
      used = true;
      password = fields.get("password");
      fields.delete("password");
      body = "";
      const result = await check({ host: HOST, username: USERNAME, password }, MongoClient);
      if (result?.ping !== true || result?.collectionAccess !== true) throw new Error("Diagnostic failed");
      // Whitelist output even if a future driver/helper returns extra details.
      reply(res, 200, { success: true, database: DATABASE, ping: result.ping === true,
        collectionAccess: result.collectionAccess === true,
        collectionCount: Number.isInteger(result.collectionCount) ? result.collectionCount : null,
        diagnosticReadOnly: true });
    } catch {
      reply(res, 400, { success: false, message: "Không kết nối được. Kiểm tra mật khẩu, quyền database và IP Access List." });
    } finally {
      password = "";
      body = "";
      if (used) stop();
    }
  });
  server.requestTimeout = 30000;
  server.headersTimeout = 15000;
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
  timer = setTimeout(() => { server.closeAllConnections?.(); stop(); }, lifetimeMs);
  return { url: `${origin}/`, server, stop };
}

module.exports = { startLocalDiagnostic };
if (require.main === module) {
  try {
    const { MongoClient } = require("mongodb");
    startLocalDiagnostic({ MongoClient }).then(({ url }) => {
      console.log(`Open in your local browser: ${url}`);
    }).catch(() => { console.error("Local diagnostic could not start."); process.exitCode = 1; });
  } catch { console.error("MongoDB driver unavailable. Configure the local dependency path first."); process.exitCode = 1; }
}
