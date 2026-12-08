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

    const tryModel = async (modelName) => {
      const cleanName = modelName.replace(/^models\//, "");
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${cleanName}:generateContent`;
      const response = await fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });
      const data = await response.json().catch(() => ({}));
      return { response, data };
    };

    const tried = new Set();
    let lastStatus = 500;
    let lastError = "Lỗi không xác định";

    for (const model of ["gemini-3.8-flash"]) {
      tried.add(model);
      const { response, data } = await tryModel(model);
      if (response.ok) {
        return new Response(JSON.stringify(data), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      lastStatus = response.status;
      lastError = `[${model}] ${data?.error?.message || JSON.stringify(data)}`;
    }

    const listRes = await fetch("https://generativelanguage.googleapis.com/v1beta/models", {
      headers: { "x-goog-api-key": apiKey },
    });
    if (listRes.ok) {
      const listData = await listRes.json().catch(() => ({}));
      const candidates = (listData.models || [])
        .filter((m) =>
          (m.supportedGenerationMethods || []).includes("generateContent") &&
          /gemini/i.test(m.name) &&
          !/embedding|imagen|veo|tts|audio|live|image|robotics|computer-use|aqa/i.test(m.name)
        )
        .map((m) => m.name.replace(/^models\//, ""))
        .sort((a, b) => {
          const aFlash = /flash/i.test(a) ? 1 : 0;
          const bFlash = /flash/i.test(b) ? 1 : 0;
          if (aFlash !== bFlash) return bFlash - aFlash;
          return b.localeCompare(a, undefined, { numeric: true });
        });

      for (const model of candidates.slice(0, 5)) {
        if (tried.has(model)) continue;
        tried.add(model);
        const { response, data } = await tryModel(model);
        if (response.ok) {
          return new Response(JSON.stringify(data), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        lastStatus = response.status;
        lastError = `[${model}] ${data?.error?.message || JSON.stringify(data)}`;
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
