var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
import { createApp } from "../server.js";
let cachedApp = null;
async function handler(req, res) {
  if (!cachedApp) {
    cachedApp = await createApp();
  }
  cachedApp(req, res);
}
__name(handler, "handler");
export {
  handler as default
};
