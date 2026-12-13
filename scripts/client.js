/*
	Installs and builds the web client in ./client (a git submodule) so that
	`npm start` serves it at http://localhost:3001/app.

	Runs from `npm install` (postinstall). It never fails the install: if the
	submodule can't be fetched or built, it prints why and the server still works.
	Set SKIP_CLIENT=1 to skip it.
*/
const { execSync } = require("node:child_process");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const root = path.join(__dirname, "..");
const clientDir = path.join(root, "client");
const mode = process.argv[2] ?? "install";

function run(cmd, cwd = root) {
    console.log(`[client] $ ${cmd}`);
    execSync(cmd, { cwd, stdio: "inherit", env: { ...process.env, npm_config_loglevel: "warn" } });
}

function main() {
    if (process.env.SKIP_CLIENT) return console.log("[client] SKIP_CLIENT is set, skipping the web client.");

    if (!fs.existsSync(path.join(clientDir, "package.json"))) {
        try {
            run("git submodule update --init client");
        } catch {
            /* reported below */
        }
    }
    if (!fs.existsSync(path.join(clientDir, "package.json"))) {
        console.warn("[client] The client/ submodule isn't checked out. Run `git submodule update --init client`, then `npm run setup:client`.");
        return;
    }

    // Reinstall when asked, or when the client's dependencies changed since the
    // last install (e.g. after a submodule bump), so `npm run build:client`
    // never builds against stale node_modules.
    const lock = path.join(clientDir, "package-lock.json");
    const manifest = fs.existsSync(lock) ? lock : path.join(clientDir, "package.json");
    const hash = crypto.createHash("sha256").update(fs.readFileSync(manifest)).digest("hex");
    const stamp = path.join(clientDir, "node_modules", ".spacebar-deps-hash");
    const stale = !fs.existsSync(stamp) || fs.readFileSync(stamp, "utf8").trim() !== hash;
    if (mode === "install" || stale) {
        if (mode !== "install") console.log("[client] Client dependencies changed since the last install; reinstalling.");
        run(fs.existsSync(lock) ? "npm ci" : "npm install", clientDir);
        fs.writeFileSync(stamp, hash + "\n");
    }
    run("npm run build", clientDir);
    console.log("[client] Web client built. `npm start` serves it at http://localhost:3001/app");
}

try {
    main();
} catch (e) {
    console.warn(`[client] Could not set up the web client: ${e.message}`);
    console.warn("[client] The server will still run; fix the error above and run `npm run setup:client`.");
}
