// Portfolio — serveur Cloudflare.
// Les vidéos (dossiers oeuvres/ et reecritures-musicales/) sont lues dans le stockage R2 "portfolio-videos",
// en pleine qualité, avec avance rapide possible. Tout le reste vient du dossier public/.
const VIDEO_FOLDERS = ["/oeuvres/", "/reecritures-musicales/"];

export default {
  async fetch(request, env) {
    const path = decodeURIComponent(new URL(request.url).pathname);
    const isVideo = VIDEO_FOLDERS.some(f => path.startsWith(f)) && env.VIDEOS;
    if (!isVideo) return env.ASSETS.fetch(request);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response(null, { status: 405 });

    const key = path.slice(1);
    const headers = new Headers({ "accept-ranges": "bytes", "cache-control": "public, max-age=604800" });

    if (request.method === "HEAD") {
      const meta = await env.VIDEOS.head(key);
      if (!meta) return env.ASSETS.fetch(request);
      meta.writeHttpMetadata(headers);
      if (!headers.has("content-type")) headers.set("content-type", "video/mp4");
      headers.set("etag", meta.httpEtag);
      headers.set("content-length", String(meta.size));
      return new Response(null, { status: 200, headers });
    }

    const obj = await env.VIDEOS.get(key, { range: request.headers, onlyIf: request.headers });
    if (obj === null) return env.ASSETS.fetch(request); // pas dans R2 : on essaie le dossier public/
    obj.writeHttpMetadata(headers);
    if (!headers.has("content-type")) headers.set("content-type", "video/mp4");
    headers.set("etag", obj.httpEtag);
    if (!("body" in obj)) return new Response(null, { status: 304, headers });

    const size = obj.size;
    if (request.headers.has("range") && obj.range) {
      const r = obj.range;
      let start, end;
      if ("suffix" in r) { start = Math.max(0, size - r.suffix); end = size - 1; }
      else { start = r.offset || 0; end = r.length != null ? start + r.length - 1 : size - 1; }
      headers.set("content-range", `bytes ${start}-${end}/${size}`);
      headers.set("content-length", String(end - start + 1));
      return new Response(obj.body, { status: 206, headers });
    }
    headers.set("content-length", String(size));
    return new Response(obj.body, { status: 200, headers });
  }
};
