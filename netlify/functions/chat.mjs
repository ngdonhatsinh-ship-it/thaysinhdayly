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
    const v1Body = { ...body };
    if (v1Body.system_instruction && !v1Body.systemInstruction) {
      v1Body.systemInstruction = v1Body.system_instruction;
      delete v1Body.system_instruction;
    }

    const attempts = [
      {
        url: `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        payload: body,
      },
      {
        url: `https://aiplatform.googleapis.com/v1/publishers/google/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
        payload: v1Body,
      },
    ];

    let lastResponse, lastData;
    for (const attempt of attempts) {
      lastResponse = await fetch(attempt.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(attempt.payload),
      });
      lastData = await lastResponse.json();
      if (lastResponse.ok) {
        return new Response(JSON.stringify(lastData), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
    }

    const preview = `${apiKey.slice(0, 6)}... (dài ${apiKey.length} ký tự)`;
    const errMsg = lastData?.error?.message || "Lỗi không xác định";
    return new Response(
      JSON.stringify({ error: `${errMsg} | Mã Netlify đang lưu: ${preview}` }),
      { status: lastResponse.status, headers: { "Content-Type": "application/json" } }
    );
  } catch (err) {
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }
};
