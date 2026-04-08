exports.handler = async (event) => {
  const headers = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Content-Type": "application/json",
  };

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }

  if (event.httpMethod !== "POST") {
    return { statusCode: 405, headers, body: JSON.stringify({ erro: "Método não permitido" }) };
  }

  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return { statusCode: 500, headers, body: JSON.stringify({ erro: "API key não configurada no servidor" }) };
  }

  try {
    const { image_base64, media_type } = JSON.parse(event.body);

    if (!image_base64 || !media_type) {
      return { statusCode: 400, headers, body: JSON.stringify({ erro: "Imagem e media_type são obrigatórios" }) };
    }

    const systemPrompt = `Você é um engenheiro civil e inspetor de obras altamente qualificado. Analise a foto da obra e retorne APENAS um JSON válido, sem markdown, sem código fence, sem explicação.

Se a imagem NÃO for de uma obra/construção, retorne: {"erro": "A imagem enviada não parece ser de uma obra ou construção. Envie uma foto de canteiro de obras, estrutura ou construção."}

Se for uma obra, retorne este JSON exato:
{
  "resumo": "descrição geral da obra em 2-3 frases",
  "progresso_pct": número de 0 a 100,
  "score_seguranca": número de 0 a 100,
  "score_qualidade": número de 0 a 100,
  "etapa_atual": "nome da etapa (fundação/estrutura/alvenaria/acabamento/etc)",
  "achados": [
    {
      "categoria": "seguranca|qualidade|prazo|material|normativa",
      "severidade": "critical|warning|ok|info",
      "titulo": "título curto",
      "descricao": "descrição detalhada",
      "norma": "NR ou NBR aplicável",
      "recomendacao": "ação recomendada"
    }
  ],
  "estimativas": {
    "dias_atraso_risco": número,
    "economia_possivel_pct": número de 0 a 100,
    "proxima_etapa": "descrição da próxima etapa",
    "alerta_clima": "alerta meteorológico se relevante ou null"
  }
}

Analise com rigor técnico. Identifique no mínimo 3 achados. Use normas brasileiras (NR-18, NBR, etc).`;

    const response = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-sonnet-4-20250514",
        max_tokens: 1000,
        system: systemPrompt,
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image",
                source: {
                  type: "base64",
                  media_type: media_type,
                  data: image_base64,
                },
              },
              {
                type: "text",
                text: "Analise esta foto de obra e retorne o JSON de análise completa.",
              },
            ],
          },
        ],
      }),
    });

    if (!response.ok) {
      const errBody = await response.text();
      console.error("Anthropic API error:", response.status, errBody);
      return {
        statusCode: 502,
        headers,
        body: JSON.stringify({ erro: `Erro na API Anthropic: ${response.status}` }),
      };
    }

    const data = await response.json();
    const text = data.content?.[0]?.text || "";

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      const match = text.match(/\{[\s\S]*\}/);
      if (match) {
        parsed = JSON.parse(match[0]);
      } else {
        return { statusCode: 502, headers, body: JSON.stringify({ erro: "Resposta da IA não é JSON válido" }) };
      }
    }

    return { statusCode: 200, headers, body: JSON.stringify(parsed) };
  } catch (err) {
    console.error("Function error:", err);
    return { statusCode: 500, headers, body: JSON.stringify({ erro: "Erro interno do servidor" }) };
  }
};
