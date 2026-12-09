let cachedModel = null;
let cachedAt = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;

export default async (req) => {
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405 });
  }

  const rawEnv = (process.env.GEMINI_API_KEY || "").trim();
  if (!rawEnv) {
    return new Response(
      JSON.stringify({ error: "Chưa có GEMINI_API_KEY trên Netlify." }),
      { status: 500, headers: { "Content-Type": "application/json" } }
    );
  }

  const match = rawEnv.match(/(AIza[0-9A-Za-z_-]{30,}|AQ\.[0-9A-Za-z._-]{30,})/);
  const apiKey = match ? match[1] : rawEnv;

  try {
    const body = await req.json();
    const headers = {
      "Content-Type": "application/json",
      "x-goog-api-key": apiKey,
    };

    const callGemini = async (modelName, timeoutMs = 15000) => {
      const cleanName = modelName.replace(/^models\//, "");
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const url = `https://generativelanguage.googleapis.com/v1beta/models/${cleanName}:generateContent`;
        const response = await fetch(url, {
          method: "POST",
          headers,
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        const data = await response.json().catch(() => ({}));
        return { response, data, cleanName };
      } finally {
        clearTimeout(timer);
      }
    };

    const activeCache =
      cachedModel && Date.now() - cachedAt < CACHE_TTL_MS ? cachedModel : null;

    // Ưu tiên bản Flash chuẩn để giữ chất lượng; tự lùi về Lite nếu giờ cao điểm bị quá tải
    const priorityModels = [
      activeCache,
      "gemini-2.5-flash",
      "gemini-flash-latest",
      "gemini-2.5-flash-lite",
      "gemini-flash-lite-latest",
    ].filter(Boolean);

    const tried = new Set();
    let lastStatus = 500;
    let lastError = "Lỗi không xác định";

    for (const model of priorityModels) {
      if (tried.has(model)) continue;
      tried.add(model);
      try {
        const { response, data, cleanName } = await callGemini(model);
        if (response.ok) {
          cachedModel = cleanName;
          cachedAt = Date.now();
          return new Response(JSON.stringify(data), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        lastStatus = response.status;
        lastError = `[${cleanName}] ${data?.error?.message || JSON.stringify(data)}`;
        if (response.status === 400 || response.status === 401 || response.status === 403) {
          break;
        }
      } catch (e) {
        lastError = `[${model}] Máy chủ phản hồi chậm, đang chuyển hướng`;
      }
    }

    // Dự phòng tự động dò mô hình Flash mới nhất nếu Google đổi tên phiên bản
    const listRes = await fetch("https://generativelanguage.googleapis.com/v1beta/models", {
      headers: { "x-goog-api-key": apiKey },
    });
    if (listRes.ok) {
      const listData = await listRes.json().catch(() => ({}));
      const candidates = (listData.models || [])
        .filter(
          (m) =>
            (m.supportedGenerationMethods || []).includes("generateContent") &&
            /flash/i.test(m.name) &&
            !/embedding|imagen|veo|tts|audio|live|image|robotics|computer-use|aqa/i.test(m.name)
        )
        .map((m) => m.name.replace(/^models\//, ""))
        .sort((a, b) => (/lite/i.test(a) ? 1 : 0) - (/lite/i.test(b) ? 1 : 0));

      for (const model of candidates.slice(0, 4)) {
        if (tried.has(model)) continue;
        tried.add(model);
        try {
          const { response, data, cleanName } = await callGemini(model);
          if (response.ok) {
            cachedModel = cleanName;
            cachedAt = Date.now();
            return new Response(JSON.stringify(data), {
              status: 200,
              headers: { "Content-Type": "application/json" },
            });
          }
          lastStatus = response.status;
          lastError = `[${cleanName}] ${data?.error?.message || JSON.stringify(data)}`;
        } catch (e) {
          lastError = `[${model}] Máy chủ phản hồi chậm`;
        }
      }
    }

    return new Response(
      JSON.stringify({ error: lastError }),
      { status: lastStatus, headers: { "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
};
