var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });
import { WebSocket, WebSocketServer } from "ws";
import { dbRepo } from "./db.js";
import { verifyToken } from "./security.js";
class RealtimeHub {
  static {
    __name(this, "RealtimeHub");
  }
  wss = null;
  clients = /* @__PURE__ */ new Set();
  attach(server) {
    if (this.wss) return;
    this.wss = new WebSocketServer({ server, path: "/ws" });
    this.wss.on("connection", (ws) => {
      let clientRecord = null;
      const authTimeout = setTimeout(() => {
        if (!clientRecord && ws.readyState === WebSocket.OPEN) {
          ws.close(4001, "Authentication timeout");
        }
      }, 8e3);
      ws.on("message", async (raw) => {
        try {
          const text = typeof raw === "string" ? raw : raw.toString("utf8");
          if (text.length > 16384) return;
          const msg = JSON.parse(text);
          if (msg.type === "auth" && typeof msg.token === "string") {
            const payload = verifyToken(msg.token);
            if (!payload) {
              ws.close(4003, "Invalid token");
              return;
            }
            const user = await dbRepo.findUserById(payload.sub);
            if (!user || user.suspended) {
              ws.close(4003, "Account inactive");
              return;
            }
            clearTimeout(authTimeout);
            if (clientRecord) {
              this.clients.delete(clientRecord);
            }
            clientRecord = {
              ws,
              userId: user._id,
              role: user.role,
              specialty: user.specialty,
              verified: user.verified
            };
            this.clients.add(clientRecord);
            this.send(ws, {
              type: "auth:ready",
              userId: user._id,
              onlineUserIds: this.getOnlineUserIds()
            });
            this.broadcastPresence();
          } else if (msg.type === "ping" && clientRecord) {
            this.send(ws, { type: "pong", ts: Date.now() });
          }
        } catch {
        }
      });
      ws.on("close", () => {
        clearTimeout(authTimeout);
        if (clientRecord) {
          this.clients.delete(clientRecord);
          this.broadcastPresence();
        }
      });
      ws.on("error", () => {
        clearTimeout(authTimeout);
        if (clientRecord) {
          this.clients.delete(clientRecord);
        }
      });
    });
  }
  send(ws, payload) {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }
  getOnlineUserIds() {
    const ids = /* @__PURE__ */ new Set();
    for (const c of this.clients) {
      ids.add(c.userId);
    }
    return [...ids];
  }
  broadcastPresence() {
    const onlineUserIds = this.getOnlineUserIds();
    for (const c of this.clients) {
      this.send(c.ws, { type: "presence:sync", onlineUserIds });
    }
  }
  emitBookingEvent(type, booking) {
    for (const c of this.clients) {
      const isOwner = c.userId === booking.customerId || c.userId === booking.providerId;
      const isAdmin = c.role === "admin";
      const isMatchingOpenProvider = c.role === "provider" && c.verified && c.specialty === booking.category && booking.providerId === null && booking.status === "requested";
      if (isOwner || isAdmin || isMatchingOpenProvider) {
        this.send(c.ws, { type, booking });
      }
    }
  }
  emitEncryptedMessage(booking, message) {
    for (const c of this.clients) {
      if (c.userId === booking.customerId || c.userId === booking.providerId) {
        this.send(c.ws, { type: "message:created", bookingId: booking._id, message });
      }
    }
  }
  emitPublicKeyUpdated(userId, publicKeyJwk, keyFingerprint) {
    for (const c of this.clients) {
      this.send(c.ws, {
        type: "key:updated",
        userId,
        publicKeyJwk,
        keyFingerprint
      });
    }
  }
  emitProviderUpdated(provider) {
    for (const c of this.clients) {
      if (c.userId === provider.id) {
        c.verified = provider.verified;
        c.specialty = provider.specialty;
      }
      if (c.userId === provider.id || c.role === "admin" || c.role === "customer") {
        this.send(c.ws, { type: "provider:updated", provider });
      }
    }
  }
  emitServiceUpdated(service) {
    for (const c of this.clients) {
      this.send(c.ws, { type: "service:updated", service });
    }
  }
  emitNotificationCreated(notification) {
    for (const c of this.clients) {
      if (c.userId === notification.userId) {
        this.send(c.ws, { type: "notification:created", notification });
      }
    }
  }
  emitNotificationsSynced(userId, unreadCount, readId) {
    for (const c of this.clients) {
      if (c.userId === userId) {
        this.send(c.ws, { type: "notifications:read", unreadCount, readId });
      }
    }
  }
}
const realtimeHub = new RealtimeHub();
export {
  realtimeHub
};
