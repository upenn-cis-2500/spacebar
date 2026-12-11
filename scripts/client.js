/*
	Installs and builds the web client in ./client (a git submodule) so that
	`npm start` serves it at http://localhost:3001/app.

	Runs from `npm install` (postinstall). It never fails the install: if the
	submodule can't be fetched or built, it prints why and the server still works.
	Set SKIP_CLIENT=1 to skip it.
*/
const { execSync } = require("node:child_process");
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

    if (mode === "install") {
        run(fs.existsSync(path.join(clientDir, "package-lock.json")) ? "npm ci" : "npm install", clientDir);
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
