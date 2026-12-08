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
    const models = ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.0-flash"];
    let lastStatus = 500;
    let lastError = "Lỗi không xác định";

    for (const model of models) {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;
      const response = await fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify(body),
      });

      const data = await response.json();
      if (response.ok) {
        return new Response(JSON.stringify(data), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      lastStatus = response.status;
      lastError = `[${model}] ${data?.error?.message || JSON.stringify(data)}`;
      if (response.status !== 404 && response.status !== 429) break;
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
