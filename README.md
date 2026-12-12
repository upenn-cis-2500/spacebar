<p align="center">
  <img width="100" src="https://raw.githubusercontent.com/spacebarchat/spacebarchat/master/branding/png/Spacebar__Icon-Rounded-Subtract.png" />
</p>
<h1 align="center">Spacebar Server</h1>

<p align="center">
  <a href="https://matrix.to/#/#spacebar:rory.gay">
    <img src="https://img.shields.io/matrix/spacebar%3Arory.gay?server_fqdn=matrix.rory.gay&fetchMode=summary&logo=matrix&logoColor=fffffff&label=Matrix" />
  </a>
  <a href="https://fermi.chat/invite/spacebar?instance=spacebar.chat">
    <img src="https://api.old.server.spacebar.chat/api/guilds/1006649183970562092/shield.svg" />
  </a>
  <a href="https://discord.gg/ZrnGQP6p3d">
    <img src="https://img.shields.io/discord/806142446094385153?color=7489d5&logo=discord&logoColor=ffffff&label=Discord" />
  </a>
  <img src="https://img.shields.io/static/v1?label=Status&message=Development&color=blue">
  <a title="Crowdin" target="_blank" href="https://translate.spacebar.chat/"><img src="https://badges.crowdin.net/fosscord/localized.svg"></a>
   <a href="https://opencollective.com/spacebar">
    <img src="https://opencollective.com/spacebar/tiers/badge.svg">
  </a>
</p>

## [About](https://spacebar.chat)

Spacebar/server is a Discord backend re-implementation and extension.
We aim to reverse engineer and add additional features to the Discord backend, while remaining completely backwards compatible with existing bots, applications, and clients.

This repository contains:

- [API Request/Response Types](/src/schemas)
- [Spacebar HTTP API server](/src/api)
- [WebSocket Gateway server](/src/gateway)
- [HTTP CDN server](/src/cdn)
- [WebRTC server](/src/webrtc)
- [Utility and Database Models](/src/util)
- [Spacebar Admin API (C#)](/extra/admin-api/Spacebar.AdminApi)
- [HTTP CDN server (C#)](/extra/admin-api/Spacebar.Cdn)
- [End to end test suite (C#)](/extra/admin-api/Tests/Spacebar.Tests)
- [C# SDK](/extra/admin-api/Utilities/Spacebar.Sdk)
- [Various other C# utilities](/extra/admin-api)

## [Documentation](https://docs.spacebar.chat)

And with documentation on how to set up your own server [here](https://docs.spacebar.chat/setup/server), docs to set up either client [here](https://docs.spacebar.chat/setup/clients/), and docs about bots [here](https://docs.spacebar.chat/setup/bots/)

## [Contributing](https://docs.spacebar.chat/contributing/)

## Web client (CIS 2500)

This fork includes a modern web client, [penn-spacebar-client](https://github.com/upenn-cis-2500/penn-spacebar-client), as a git submodule in `client/`. The server serves it at `/app` from the same process.

```bash
git clone --recursive https://github.com/upenn-cis-2500/spacebar.git
cd spacebar
npm install     # also installs and builds the client (fetches the submodule if needed)
npm start       # builds the server on first run, then serves everything on :3001
```

Open <http://localhost:3001>; it redirects to the client at `/app`.

The server needs Postgres and its endpoint URLs. A minimal setup for local use:

```bash
# .env
DATABASE=postgres://postgres:postgres@localhost:5432/spacebar
CONFIG_PATH=./config.json
```

```json
{
    "general": { "serverName": "http://localhost:3001" },
    "api": { "endpointPublic": "http://localhost:3001/api/v9" },
    "cdn": { "endpointPublic": "http://localhost:3001", "endpointPrivate": "http://localhost:3001" },
    "gateway": { "endpointPublic": "ws://localhost:3001" }
}
```

Useful scripts:

| Command                     | What it does                                                                              |
| --------------------------- | ----------------------------------------------------------------------------------------- |
| `npm run build:client`      | Rebuild the client after changing it.                                                     |
| `npm run dev:client`        | Run the client with hot reload at http://localhost:5173/app/ against the server on :3001. |
| `npm run setup:client`      | Re-run the client install and build.                                                      |
| `SKIP_CLIENT=1 npm install` | Install the server without the client.                                                    |
| `CLIENT_DIR=none npm start` | Start without serving the client.                                                         |

## Clients

You _should_ be able to use any client designed for Discord.com to connect to a Spacebar instance.
However, some incompatibilities still exist between Spacebar and Discord. For this reason, not every client will connect.  
We recommend using [Fermo](https://fermo.sovr.top/login?instance=spacebar.chat) as a solid starting point on your adventure in the SpaceBar!
You can explore other clients with the [Spacebar Explorer](https://spacebar-explorer.sovr.top/clients).
