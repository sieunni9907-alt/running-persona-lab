const fs = require("node:fs/promises");
const { randomUUID } = require("node:crypto");
const OpenAI = require("openai");

const LENGTH_RULES = {
  short: "3~5문장으로 답하세요.",
  medium: "6~10문장으로 답하세요.",
  deep: "10~18문장으로 답하세요.",
};

function parseJsonValue(text) {
  const trimmed = String(text || "").trim();

  try {
    return JSON.parse(trimmed);
  } catch {
    // continue
  }

  const fenced = trimmed.match(/```json\s*([\s\S]*?)```/i);
  if (fenced?.[1]) {
    return JSON.parse(fenced[1]);
  }

  const firstBracket = trimmed.indexOf("[");
  const lastBracket = trimmed.lastIndexOf("]");
  if (firstBracket >= 0 && lastBracket > firstBracket) {
    try {
      return JSON.parse(trimmed.slice(firstBracket, lastBracket + 1));
    } catch {
      // continue
    }
  }

  const firstBrace = trimmed.indexOf("{");
  const lastBrace = trimmed.lastIndexOf("}");
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return JSON.parse(trimmed.slice(firstBrace, lastBrace + 1));
  }

  throw new Error("Could not parse JSON from model output");
}

class PersonaInterviewEngine {
  constructor({ personasPath, openAiApiKey, model }) {
    this.personasPath = personasPath;
    this.model = model;
    this.personas = null;
    this.client = openAiApiKey ? new OpenAI({ apiKey: openAiApiKey }) : null;
  }

  ensureClient() {
    if (!this.client) {
      throw new Error("OPENAI_API_KEY is missing on server");
    }
    return this.client;
  }

  async loadPersonas() {
    if (this.personas) {
      return this.personas;
    }

    const raw = await fs.readFile(this.personasPath, "utf8");
    const parsed = JSON.parse(raw);
    const personas = Array.isArray(parsed.personas) ? parsed.personas : [];

    if (personas.length !== 4) {
      throw new Error("running_personas_detailed.json must contain 4 personas");
    }

    this.personas = personas;
    return personas;
  }

  filterPersonas(personas, filter) {
    if (filter === "all") return personas;
    if (filter === "beginner") return personas.filter((p) => String(p.segment).includes("입문"));
    if (filter === "record") return personas.filter((p) => String(p.segment).includes("기록"));
    if (filter === "female") return personas.filter((p) => p.gender === "여성");
    if (filter === "male") return personas.filter((p) => p.gender === "남성");
    if (typeof filter === "string" && filter.startsWith("persona:")) {
      const id = filter.replace("persona:", "");
      return personas.filter((p) => p.id === id);
    }
    return personas;
  }

  getPersonaHistory(allTurns, personaId) {
    return allTurns
      .map((turn) => {
        const response = Array.isArray(turn.responses)
          ? turn.responses.find((item) => item.personaId === personaId)
          : null;

        if (!response) {
          return null;
        }

        return {
          question: turn.question,
          answer: response.answer,
        };
      })
      .filter(Boolean);
  }

  buildPersonaPrompt({ question, personas, turns, responseLength }) {
    const payload = personas.map((persona) => ({
      personaId: persona.id,
      personaName: persona.name,
      personaJson: persona,
      history: this.getPersonaHistory(turns, persona.id),
    }));

    const systemPrompt = [
      "당신은 러닝 UX 인터뷰 시뮬레이터다.",
      "입력되는 각 persona JSON 원문을 축약하지 말고, persona별로 완전히 다른 실제 참여자처럼 답변을 생성하라.",
      "각 persona는 자신의 경험만 말해야 하며 기획자/전문가처럼 길게 솔루션을 제안하지 않는다.",
      "질문이 애매해도 해당 persona의 생활 맥락에서 성실하게 답한다.",
      "여성/남성 차이는 스테레오타입이 아니라 안전, 숙련도, 생활 루틴, 행동 패턴 차이로 반영한다.",
      LENGTH_RULES[responseLength] || LENGTH_RULES.medium,
      "반드시 JSON 배열만 출력하라.",
      '[{"personaId":"string","answer":"string"}]',
    ].join("\n");

    const userPrompt = [
      `질문: ${question}`,
      "아래 persona 목록의 순서와 personaId를 유지해 각각 답하라.",
      "모든 answer는 한국어여야 한다.",
      JSON.stringify(payload, null, 2),
    ].join("\n\n");

    return { systemPrompt, userPrompt };
  }

  buildInsightPrompt({ question, responses }) {
    const systemPrompt = [
      "당신은 러닝 UX 리서치 분석가다.",
      "입력된 다중 퍼소나 응답을 비교 분석해 아래 JSON 형식으로만 답한다.",
      "필수 키: commonPoints, differences, expectedPainPoints, productOpportunities, followUpQuestions",
      "각 키 값은 문자열 배열이다.",
      "followUpQuestions는 정확히 3개 문장으로 만든다.",
      "JSON 외 텍스트를 출력하지 않는다.",
    ].join("\n");

    const userPrompt = [
      `질문: ${question}`,
      "퍼소나 응답 목록(JSON):",
      JSON.stringify(responses, null, 2),
    ].join("\n\n");

    return { systemPrompt, userPrompt };
  }

  async callModel({ systemPrompt, userPrompt, temperature }) {
    const client = this.ensureClient();

    const response = await client.responses.create({
      model: this.model,
      temperature,
      input: [
        {
          role: "system",
          content: [{ type: "input_text", text: systemPrompt }],
        },
        {
          role: "user",
          content: [{ type: "input_text", text: userPrompt }],
        },
      ],
    });

    const text = String(response.output_text || "").trim();
    if (!text) {
      throw new Error("Empty model output");
    }

    return text;
  }

  async generateTurn({ question, filter, responseLength, sessionTurns }) {
    const personas = await this.loadPersonas();
    const targetPersonas = this.filterPersonas(personas, filter);

    if (targetPersonas.length === 0) {
      throw new Error("No personas found for this filter");
    }

    const personaPrompt = this.buildPersonaPrompt({
      question,
      personas: targetPersonas,
      turns: sessionTurns,
      responseLength,
    });

    const personaRaw = await this.callModel({
      ...personaPrompt,
      temperature: 0.9,
    });

    const personaParsed = parseJsonValue(personaRaw);
    if (!Array.isArray(personaParsed)) {
      throw new Error("Invalid persona response format");
    }

    const byId = new Map(personaParsed.map((item) => [item.personaId, item.answer]));

    const responses = targetPersonas.map((persona) => {
      const answer = byId.get(persona.id);
      if (!answer || typeof answer !== "string") {
        throw new Error(`Missing answer for ${persona.name}`);
      }

      return {
        personaId: persona.id,
        personaName: persona.name,
        segment: persona.segment,
        gender: persona.gender,
        answer: answer.trim(),
      };
    });

    const insightPrompt = this.buildInsightPrompt({ question, responses });
    const insightRaw = await this.callModel({
      ...insightPrompt,
      temperature: 0.4,
    });

    const insightParsed = parseJsonValue(insightRaw);

    const insights = {
      commonPoints: Array.isArray(insightParsed.commonPoints) ? insightParsed.commonPoints : [],
      differences: Array.isArray(insightParsed.differences) ? insightParsed.differences : [],
      expectedPainPoints: Array.isArray(insightParsed.expectedPainPoints) ? insightParsed.expectedPainPoints : [],
      productOpportunities: Array.isArray(insightParsed.productOpportunities)
        ? insightParsed.productOpportunities
        : [],
      followUpQuestions: Array.isArray(insightParsed.followUpQuestions)
        ? insightParsed.followUpQuestions.slice(0, 3)
        : [],
    };

    return {
      id: randomUUID(),
      createdAt: new Date().toISOString(),
      question,
      responseLength,
      filter,
      personaIds: targetPersonas.map((persona) => persona.id),
      responses,
      insights,
    };
  }
}

module.exports = { PersonaInterviewEngine };
