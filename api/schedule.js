// OneSignal bildirim altyapısı — Vercel / Express sunucu fonksiyonu
//
// POST { title, body, endAt, externalId?, userId? }
//   -> endAt zamanında planlanmış push bildirimi oluşturur.
// PUT { id }
//   -> Planlanmış bildirimi iptal eder (OneSignal DELETE /notifications/{id}?app_id=...).

const APP_ID = "c56e2d53-32f3-4b3e-a4da-0f0c8f69ced9";
const OS_API = "https://onesignal.com/api/v1";

// Basit bellek-içi hız sınırı (IP başına dakikada en fazla 30 istek)
const rateBucket = new Map();
const RATE_WINDOW_MS = 60_000;
const RATE_MAX = 30;

function getClientIp(req) {
  const remote = req.socket?.remoteAddress || "";
  const isProxy = !remote || remote === "127.0.0.1" || remote === "::1" || remote.startsWith("::ffff:127.") || remote.startsWith("10.") || remote.startsWith("172.") || remote.startsWith("192.168.");
  const fwd = req.headers?.["x-forwarded-for"];
  if (isProxy && typeof fwd === "string" && fwd.trim()) {
    const parts = fwd.split(",").map((s) => s.trim()).filter(Boolean);
    if (parts.length) return parts[parts.length - 1];
  }
  return remote || "unknown";
}

function checkRateLimit(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  const entry = rateBucket.get(ip);
  if (!entry || now - entry.start > RATE_WINDOW_MS) {
    rateBucket.set(ip, { start: now, count: 1 });
    if (rateBucket.size > 500) {
      for (const [k, v] of rateBucket) {
        if (now - v.start > RATE_WINDOW_MS) rateBucket.delete(k);
      }
    }
    return true;
  }
  entry.count += 1;
  return entry.count <= RATE_MAX;
}

const SAFE_ID_RE = /^[a-zA-Z0-9._:-]{1,128}$/;
const scheduledOwners = new Map();

function getRequestHost(req) {
  const xfh = req.headers?.["x-forwarded-host"];
  if (typeof xfh === "string" && xfh.trim()) return xfh.split(",")[0].trim();
  return req.headers?.host || "";
}

function isAllowedHostUrl(rawUrl, host) {
  try {
    const u = new URL(rawUrl);
    if (host && u.host === host) return true;
    if (process.env.APP_URL) {
      const allowed = new URL(process.env.APP_URL);
      if (u.origin === allowed.origin) return true;
    }
    if (u.hostname === "localhost" || u.hostname === "127.0.0.1") return true;
  } catch {
    return false;
  }
  return false;
}

function isAllowedOrigin(req) {
  const origin = req.headers?.origin;
  const host = getRequestHost(req);
  if (origin) return isAllowedHostUrl(origin, host);
  const referer = req.headers?.referer;
  if (referer) return isAllowedHostUrl(referer, host);
  const hostName = host.split(":")[0];
  return hostName === "localhost" || hostName === "127.0.0.1";
}

function targetOf({ userId, externalId } = {}) {
  const hasExt = externalId !== undefined && externalId !== null && externalId !== "";
  const hasUsr = userId !== undefined && userId !== null && userId !== "";
  if (hasExt) {
    if (typeof externalId !== "string" || !SAFE_ID_RE.test(externalId)) return { error: "Geçersiz externalId" };
    return { target: { include_external_user_ids: [externalId] }, ownerKey: `ext:${externalId}` };
  }
  if (hasUsr) {
    if (typeof userId !== "string" || !SAFE_ID_RE.test(userId)) return { error: "Geçersiz userId" };
    return { target: { include_player_ids: [userId] }, ownerKey: `usr:${userId}` };
  }
  return { error: "userId veya externalId gerekli" };
}

export default async function handler(req, res) {
  try {
    if (!isAllowedOrigin(req)) {
      res.status(403).json({ error: "İzin verilmeyen köken (origin)" });
      return;
    }
    if (!checkRateLimit(req)) {
      res.status(429).json({ error: "Çok fazla istek, lütfen biraz bekleyin" });
      return;
    }

    // --- Planlanmış bildirim oluştur ---
    if (req.method === "POST") {
      const { title, body, endAt, userId, externalId } = req.body || {};
      if (!title || !body || !endAt) {
        res.status(400).json({ error: "title, body, endAt gerekli" });
        return;
      }
      if (typeof title !== "string" || typeof body !== "string" || title.length > 160 || body.length > 400) {
        res.status(400).json({ error: "Geçersiz bildirim içeriği" });
        return;
      }
      if (typeof endAt !== "string" && typeof endAt !== "number") {
        res.status(400).json({ error: "endAt geçerli bir tarih değil" });
        return;
      }
      const sendAt = new Date(endAt);
      if (isNaN(sendAt)) {
        res.status(400).json({ error: "endAt geçerli bir tarih değil" });
        return;
      }
      if (sendAt.getTime() < Date.now()) {
        res.status(400).json({ error: "endAt geçmiş bir tarih olamaz" });
        return;
      }

      const resolved = targetOf({ userId, externalId });
      if (resolved.error) {
        res.status(400).json({ error: resolved.error });
        return;
      }

      if (!process.env.ONESIGNAL_REST_API_KEY) {
        res.status(500).json({ error: "ONESIGNAL_REST_API_KEY ortam değişkeni tanımlı değil" });
        return;
      }
      const headers = {
        "Content-Type": "application/json",
        "Authorization": `Basic ${process.env.ONESIGNAL_REST_API_KEY}`
      };

      const payload = {
        app_id: APP_ID,
        headings: { en: title, tr: title },
        contents: { en: body, tr: body },
        send_after: sendAt.toUTCString(),
        web_push_topic: "odak-timer",
        ...resolved.target
      };
      if (process.env.APP_URL) payload.launch_url = process.env.APP_URL;

      const r = await fetch(`${OS_API}/notifications`, {
        method: "POST",
        headers,
        body: JSON.stringify(payload)
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        res.status(502).json({ error: data || { status: r.status } });
        return;
      }
      if (data?.id) {
        scheduledOwners.set(data.id, { ownerKey: resolved.ownerKey, exp: sendAt.getTime() + 60_000 });
        if (scheduledOwners.size > 1000) {
          const now = Date.now();
          for (const [k, v] of scheduledOwners) {
            if (v.exp < now) scheduledOwners.delete(k);
          }
        }
      }
      res.status(200).json({ ok: true, id: data.id });
      return;
    }

    // --- Planlanmış bildirimi iptal et ---
    if (req.method === "PUT") {
      const { id, userId, externalId } = req.body || {};
      if (!id || typeof id !== "string" || !SAFE_ID_RE.test(id)) {
        res.status(400).json({ error: "id gerekli" });
        return;
      }
      const ownerRecord = scheduledOwners.get(id);
      if (ownerRecord) {
        const callerExt = typeof externalId === "string" && SAFE_ID_RE.test(externalId) ? `ext:${externalId}` : null;
        const callerUsr = typeof userId === "string" && SAFE_ID_RE.test(userId) ? `usr:${userId}` : null;
        if (ownerRecord.ownerKey !== callerExt && ownerRecord.ownerKey !== callerUsr) {
          res.status(403).json({ error: "Bu bildirimi iptal etme yetkiniz yok" });
          return;
        }
      }
      if (!process.env.ONESIGNAL_REST_API_KEY) {
        res.status(500).json({ error: "ONESIGNAL_REST_API_KEY ortam değişkeni tanımlı değil" });
        return;
      }
      const headers = {
        "Content-Type": "application/json",
        "Authorization": `Basic ${process.env.ONESIGNAL_REST_API_KEY}`
      };
      const r = await fetch(`${OS_API}/notifications/${encodeURIComponent(id)}?app_id=${APP_ID}`, {
        method: "DELETE",
        headers
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        res.status(502).json({ error: data || { status: r.status } });
        return;
      }
      scheduledOwners.delete(id);
      res.status(200).json({ ok: true });
      return;
    }

    res.status(405).send("POST (planla) veya PUT (iptal) kullan");
  } catch (e) {
    res.status(500).json({ error: String(e) });
  }
}
