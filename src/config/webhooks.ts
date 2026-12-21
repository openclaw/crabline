const host = "127.0.0.1";

export const DEFAULT_WEBHOOKS = {
  discord: { host, path: "/discord/interactions", port: 8788 },
  feishu: { host, path: "/feishu/webhook", port: 8795 },
  googlechat: { host, path: "/googlechat/webhook", port: 8792 },
  imessage: { host, path: "/imessage/webhook", port: 8796 },
  matrix: { host, path: "/matrix/webhook", port: 8797 },
  mattermost: { host, path: "/mattermost/webhook", port: 8793 },
  msteams: { host, path: "/msteams/webhook", port: 8791 },
  slack: { host, path: "/slack/events", port: 8787 },
  telegram: { host, path: "/telegram/webhook", port: 8790 },
  whatsapp: { host, path: "/whatsapp/webhook", port: 8789 },
  zalo: { host, path: "/zalo/webhook", port: 8794 },
};
